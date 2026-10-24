# Rollen und Berechtigungen

[Dokumentation](README.md) · [Sicherheitsarchitektur](security-architecture.md) ·
[Benutzerhandbuch](benutzerhandbuch.md)

Das Backend entscheidet über Zugriff. Rollen liefern Standardrechte; individuelle Overrides ergänzen oder
entziehen diese Rechte. Mandant, Eigentümer und Objektzustand werden zusätzlich geprüft. Frontend-Gates
verbessern die Bedienung, ersetzen aber keine serverseitige Autorisierung.

## Quellen und Auswertung

| Quelle                                                                                        | Aufgabe                                        |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| [AppPermission](../backend/src/main/java/at/jtphysio/user/AppPermission.java)                 | Enum aller Berechtigungen                      |
| [RolePermissions](../backend/src/main/java/at/jtphysio/user/RolePermissions.java)             | Standardmatrix und Override-Auswertung         |
| [PermissionService](../backend/src/main/java/at/jtphysio/security/PermissionService.java)     | Serverseitige Abfrage effektiver Rechte        |
| [UserPermissionService](../backend/src/main/java/at/jtphysio/user/UserPermissionService.java) | Änderung und Schutzregeln individueller Rechte |
| [PermissionCatalog](../backend/src/main/java/at/jtphysio/user/PermissionCatalog.java)         | Kategorien, Beschreibungen und sensible Rechte |

Ein Benutzer hat genau eine Standardrolle: `ADMIN`, `THERAPIST` oder `MITARBEITER`. `AppUserPrincipal` enthält
aktuelle Rechte und liefert ergänzend `ROLE_*`-/`PERM_*`-Authorities. Maßgeblich für die Fachendpunkte ist
`PermissionService`.

## Standardmatrix

Die Tabelle beschreibt **Rollen ohne individuelle Overrides**. Ein Recht allein umgeht keine Mandanten-,
Eigentümer- oder Zustandsprüfung.

| Berechtigung                                                                         | ADMIN                 | THERAPIST             | MITARBEITER |
| ------------------------------------------------------------------------------------ | --------------------- | --------------------- | ----------- |
| `PATIENT_READ`                                                                       | Ja                    | Ja                    | Ja          |
| `PATIENT_CREATE`, `PATIENT_UPDATE`, `PATIENT_ARCHIVE`                                | Ja                    | Ja                    | Nein        |
| `DOCUMENT_READ`                                                                      | Ja                    | Ja                    | Ja          |
| `DOCUMENT_GENERATE_AI`, `AI_DOCUMENT_GENERATE`                                       | Ja                    | Ja                    | Nein        |
| `DOCUMENT_UPDATE`, `DOCUMENT_APPROVE`, `DOCUMENT_REJECT`                             | Ja, mit Objektprüfung | Eigene Entwürfe       | Nein        |
| `NOTE_READ`                                                                          | Ja                    | Ja                    | Ja          |
| `NOTE_CREATE`                                                                        | Ja                    | Ja                    | Nein        |
| `APPOINTMENT_READ`, `APPOINTMENT_CREATE`                                             | Ja                    | Ja                    | Ja          |
| `COMMUNICATION_READ`                                                                 | Ja                    | Ja                    | Ja          |
| `COMMUNICATION_CREATE`, `COMMUNICATION_SEND`                                         | Ja                    | Ja, mit Objektprüfung | Nein        |
| `ACTIVITY_READ_SELF`                                                                 | Nein                  | Ja                    | Ja          |
| `AUDIT_READ`                                                                         | Ja                    | Nein                  | Nein        |
| `USER_READ`, `USER_CREATE`, `USER_UPDATE`, `USER_PASSWORD_RESET`, `USER_ROLE_ASSIGN` | Ja                    | Nein                  | Nein        |
| `AI_MODEL_READ`                                                                      | Ja                    | Ja                    | Nein        |
| `AI_PROVIDER_MANAGE`, `AI_PROMPT_READ`, `AI_PROMPT_MANAGE`, `AI_EVALUATION_RUN`      | Ja                    | Nein                  | Nein        |
| `SETTINGS_READ`                                                                      | Ja                    | Ja                    | Ja          |
| `SETTINGS_MANAGE`, `CONSENT_READ`, `CONSENT_MANAGE`                                  | Ja                    | Nein                  | Nein        |

ADMIN erhält standardmäßig alle Enum-Rechte außer `ACTIVITY_READ_SELF`. Nicht jede Enum-Konstante entspricht
einer eigenständigen Operation: `DOCUMENT_DELETE`, `NOTE_UPDATE/DELETE`, `APPOINTMENT_UPDATE/DELETE` und
`ACTIVITY_READ_ORGANISATION` sind reservierte Rechte ohne entsprechenden allgemeinen CRUD-Endpunkt.
`USER_DISABLE` ist im Katalog als sensibles Recht erfasst; die aktuelle Kontostatusänderung erfolgt über den
Benutzer-Updatepfad. Die bloße Vergabe eines reservierten Rechts aktiviert keine fehlende Funktion.

`DOCUMENT_UPDATE` ist bereits aktiv für das Speichern eines Dokumententwurfs und nicht mehr reserviert.
`AI_DOCUMENT_GENERATE` ist ein Kompatibilitätsalias; die Controllerprüfung verwendet den dokumentierten
Generierungsvertrag.

## Individuelle Overrides

Effektive Rechte entstehen aus Rollenrechten und expliziten Benutzerentscheidungen:

- Kein Eintrag: von der Rolle geerbt.
- `true`: zusätzlich erlaubt.
- `false`: entzogen, auch gegenüber einem ADMIN-Standardrecht.

Die Einträge liegen in `user_permission_override`, eindeutig je Benutzer und Permission. Der Principal wird
pro Anfrage aus dem aktuellen Benutzerstand geladen; ein Re-Login ist für die serverseitige Wirkung nicht
erforderlich. Die Oberfläche muss ihre angezeigten Rechte gegebenenfalls neu laden.

Der Schreibendpunkt ersetzt den Override-Satz. Ein leeres Objekt bedeutet daher Rückkehr zu geerbten Rechten,
nicht „keine Änderung“. Änderungen werden mit Akteur, Ziel und betroffenem Recht als `USER_PERMISSION_GRANTED`
bzw. `USER_PERMISSION_REVOKED` auditiert.

Schutzregeln:

- Fremde Organisation: 404.
- Eigene Overrides ändern: abgewiesen.
- Sensible Rechte vergeben/entziehen: zusätzliche Prüfung von `USER_ROLE_ASSIGN`.
- Rollenänderung: ebenfalls `USER_ROLE_ASSIGN` erforderlich.
- Schutz des letzten aktiven Administrators und seiner Verwaltungsrechte.

## Endpunkte und Objektprüfung

Typische Controllerprüfung:

```java
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
```

Dokumentfreigabe kombiniert Permission und Eigentümerprüfung:

```java
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_APPROVE)"
    + " and @perm.isDocumentOwner(#patientId, #documentId)")
```

| API-Bereich                                   | Relevante Prüfung                                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Patienten                                     | Lesen, Anlegen, Ändern; Archiv-/Purge-/Importoperationen über `PATIENT_ARCHIVE`                                                   |
| Dokumentation                                 | Lesen, Erzeugen, Bearbeiten, Freigeben/Ablehnen; Owner und Zustand zusätzlich                                                     |
| Notizen / Whisper                             | `NOTE_READ` / `NOTE_CREATE`, dazu Patient und Organisation                                                                        |
| Termine                                       | `APPOINTMENT_READ` / `APPOINTMENT_CREATE`                                                                                         |
| Kommunikation                                 | `COMMUNICATION_READ/CREATE/SEND`, Owner und Freigabestatus                                                                        |
| Audit                                         | `AUDIT_READ`; eigene Aktivitäten separat über `ACTIVITY_READ_SELF`                                                                |
| KI-Modelle                                    | Lesen `AI_MODEL_READ`, Auswahl ändern `AI_PROVIDER_MANAGE`                                                                        |
| Benutzer                                      | Listen `USER_READ`, Anlegen `USER_CREATE`, Ändern `USER_UPDATE`, Reset `USER_PASSWORD_RESET`; Rollenänderung zusätzlich geschützt |
| Integration Studio / Google / Eventverwaltung | `SETTINGS_MANAGE`; externe Callbackpfade prüfen eigene Protokolle                                                                 |
| Portal                                        | Eigene Zugangstokens und persönliche Freigaben; keine pauschale Mitarbeiterfreigabe                                               |

Wichtige Verwaltungsendpunkte:

- `GET /api/admin/permissions/catalog`, `/roles`, `/overview`
- `GET /api/admin/users/{id}/permissions`
- `PUT /api/admin/users/{id}/permissions`

Die Berechtigung richtet sich nach der jeweiligen Methodenannotation und zusätzlichen Serviceprüfungen. Eine
Annotation auf Klassenebene nicht pauschal als zusätzliche UND-Bedingung aller Methoden interpretieren.

## Frontend und Audit

Das Frontend nutzt die vom Backend gelieferten effektiven Permissions aus der Anmeldung bzw. `/api/auth/me`.
Navigation, CASL und Routenprüfungen spiegeln diese für die Bedienung. Ein veränderter Rollenwert im Browser
gewährt keine Serverrechte. CASL enthält für Administratoren einen breiten `manage-all`-Pfad; einzelne
Overrides deshalb immer an der Backendantwort und nicht allein an einer sichtbaren Schaltfläche beurteilen.

Die Benutzerverwaltung zeigt Rollenvergleich, geerbte und überschriebene Rechte, Suche, Kategorien und
Änderungsübersicht. Besonders sensible Änderungen besitzen zusätzliche Bestätigungen. Standardmäßig sehen
Therapeuten und Mitarbeiter ihre Aktivitäten; Administratoren nutzen den organisationsweiten Audit.

## Prüfungen und Weiterentwicklung

Prüfeinstiege sind `PermissionServiceTest`, `RbacMatrixTest`, `UserPermissionOverrideTest`,
`DocumentAccessPolicyTest`, `TenantIsolationTest` und `ArchitectureTest`. Frontendtests decken Abilities,
Rollen, Navigation und Permission-Helfer ab; `frontend/e2e/roles.spec.ts` prüft die Bedienoberfläche.

Keine historischen Testzahlen als aktuellen Nachweis übernehmen. Neue Endpunkte benötigen eine ausdrückliche
Permission, Mandantenprüfung, gegebenenfalls Objekt-/Zustandsprüfung und passende Negativtests. Anschließend
Matrix und Benutzerhandbuch aktualisieren. Prüfkommandos: [DEVELOPMENT.md](DEVELOPMENT.md).
