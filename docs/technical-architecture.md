# Technische Architektur

[Dokumentation](README.md) · [Sicherheit](security-architecture.md) ·
[Berechtigungen](SECURITY-PERMISSIONS.md) · [Konfiguration](CONFIGURATION.md)

JT Health ist ein modularer Spring-Boot-Monolith mit React-Oberfläche und PostgreSQL. Optionale Dienste
übernehmen Transkription, Dokumentextraktion und Integrationssimulation. Dieser Überblick beschreibt den
Code-Arbeitsstand, nicht die aktuelle Konfiguration eines bestimmten Servers.

## System und Datenflüsse

```mermaid
flowchart LR
    U[Browser] --> P[HTTPS Proxy und Frontend]
    P --> B[Spring Boot Backend]
    B --> D[(PostgreSQL)]
    B --> AI[Kilo oder DeepSeek]
    B --> W[Whisper]
    B --> O[PDF und OCR Worker]
    B --> R[Referenzanbieter Simulation]
    B --> G[Google Calendar]
    E[Stripe Cal.com Svix] --> B
```

KI und Google sind externe Verbindungen. Whisper, Dokumentworker und Referenzanbieter sind selbst gehostete
Dienste. Browser-Spracherkennung ist eine separate Browserfunktion und folgt nicht dem Whisper-Datenpfad. Alle
optionalen Verbindungen benötigen ihre dokumentierte Konfiguration.

| Baustein               | Technik / Quelle                                         | Aufgabe                                        |
| ---------------------- | -------------------------------------------------------- | ---------------------------------------------- |
| Frontend               | React, TypeScript, Vite, nginx; [frontend](../frontend/) | Fachoberfläche, Entwurfsbearbeitung und Portal |
| Backend                | Java 21, Spring Boot 3.5; [backend](../backend/)         | Autorisierung, Fachlogik und API               |
| Datenbank              | PostgreSQL 17, JPA/Hibernate, Flyway                     | Fachdaten, Sitzungen, Aufträge und Audit       |
| KI                     | `DocumentAiClient`, `AiClientFactory`                    | `mock`, `kilo`, `deepseek`                     |
| Transkription          | [whisper](../whisper/)                                   | faster-whisper auf CPU, INT8                   |
| Dokumentextraktion     | [document-worker](../document-worker/)                   | PDFium und Tesseract im isolierten Container   |
| Integrationstestdienst | [reference-provider](../reference-provider/)             | Simulierte OAuth-/SMART- und Anbieterabläufe   |
| Betrieb                | [scripts](../scripts/), [ops/pilot](../ops/pilot/)       | Release, Backup, Restore und Monitoring        |

Das Frontend spricht die API same-origin an. nginx leitet `/api/` an `backend:8080` weiter. Vite verwendet bei
lokaler Entwicklung standardmäßig `http://localhost:8095`. Der öffentliche `/healthz`-Pfad fragt
Backend-Health ab. Der Backendprozess verwendet keine Frontend-API-Schlüssel.

## Modulstruktur

Im Backend liegen REST-Controller typischerweise unter `api`, Anwendungsdienste unter `application` und
Fachmodelle/Repositories unter `domain`. Querschnittsfunktionen liegen unter `security`, `config`, `ai`,
`audit`, `admin` und `common`; Integrationen unter `integration`.

[ArchitectureTest](../backend/src/test/java/at/jtphysio/ArchitectureTest.java) prüft Modulgrenzen und die
serverseitige Prompt-Verwendung. Ein Master-Prompt wird nicht über die reguläre Metadaten-API an den Browser
ausgeliefert. Das ist von einer möglichen Offenlegung durch ein externes Sprachmodell zu unterscheiden;
hierfür bestehen zusätzliche heuristische Kontrollen.

## Anmeldung und Berechtigungen

- Mitarbeiter melden sich mit Benutzername und Passwort an. Der Pilot verlangt zusätzlich provisionierte
  Administrator-MFA.
- Das Access-JWT liegt in `jthealth_access` mit `Path=/`; das opaque Refresh-Token in `jthealth_refresh` mit
  `Path=/api`. Standardattribute: `HttpOnly`, `Secure`, `SameSite=Strict`.
- Refresh-Tokens werden gehasht gespeichert, rotiert und bei Wiederverwendung widerrufen. Das alte Cookie mit
  `Path=/api/auth` wird beim Login/Logout entfernt.
- Der Mitarbeiter-JWT-Filter liest Cookies, keinen allgemeinen Bearer-Fallback. Integrationsclients und
  Patientenportal haben eigene, begrenzte Tokenverträge.
- `PermissionService` wertet Rollen und individuelle Overrides aus. Das Backend prüft zusätzlich Mandant,
  Eigentümer und Objektzustand. Frontendrechte steuern die Bedienbarkeit und ersetzen keine Zugriffskontrolle.
- Logout widerruft das aktuelle Access-JWT im instanzlokalen `RevokedJwtStore`. Kontodeaktivierung wird bei
  der Authentifizierung erneut geprüft. Grenzen bei Neustart, mehreren Instanzen und weiteren bereits
  ausgegebenen Tokens stehen in der [Sicherheitsarchitektur](security-architecture.md).

Die vollständige Rollenmatrix steht in [SECURITY-PERMISSIONS.md](SECURITY-PERMISSIONS.md).

## Mandantentrennung

Die Organisation stammt beim Mitarbeiterzugriff aus dem authentifizierten Principal. Fachzugriffe verwenden
organisationsgebundene Abfragen; fremde oder nicht vorhandene Objekte liefern typischerweise 404.
Integrations- und Portalzugänge leiten ihren Scope aus dem jeweils geprüften Zugang ab.

Prompt-Versionen, Testfälle und Evaluationen sind seit V22/V23 mandantengebunden. Provisionierung und
Migration übernehmen die Zuordnung; das Löschen von Evaluationshistorie ist organisationsbezogen. Der
Anbieterregisterbestand und die zentrale Kilo-Modellauswahl sind dagegen installationsweite Konfiguration. Ein
Mehrmandantenbetrieb muss diese gemeinsame Modellauswahl berücksichtigen.

## Dokumentation und KI

```text
Behandlungsnotiz → Eingabe prüfen → KI-Auftrag → DRAFT
                                            → Bearbeiten → Freigeben / Ablehnen
```

1. Der Dienst prüft Berechtigung, Patientenzugehörigkeit, Eingabe und Prompt-/Modellauswahl.
2. Externe KI verlangt die Praxisfreigabe. Fehlende Einwilligung ist ein Fehler, kein stiller Wechsel zu Mock.
3. Die Pseudonymisierung ersetzt bekannte Identifikatoren und erzeugt stabile HMAC-basierte
   Patientenreferenzen. Der Modusname `ANONYMIZE` garantiert keine Anonymität.
4. Provideraufrufe erfolgen außerhalb langer Datenbanktransaktionen. Antwortvalidierung verwirft unter anderem
   fehlende, leere, abgelehnte oder unvollständige Antworten.
5. Das Ergebnis bleibt ein Entwurf. Modell, Anbieter, Promptbezug und handelnde Personen werden
   nachvollziehbar erfasst.
6. Freigabe oder Ablehnung erfordern eine ausdrückliche menschliche Aktion und passende Rechte. Zustands- und
   Versionskonflikte werden nicht still überschrieben.

Kilo-Modelle stammen aus dem konfigurierten Katalog; die Adminauswahl kann persistent gespeichert werden.
Prompt-Evaluationen unterstützen Strukturmarker, Bewertungen und begründete Annahmen von Ergebnissen. Ein
bestandener Strukturtest ersetzt keine fachliche Bewertung.

`AI_FALLBACK_TO_MOCK` ist im allgemeinen Spring-Profil standardmäßig aus, im Demo-Profil standardmäßig erlaubt
und im Pilot aus. Ein tatsächlich verwendeter Fallback wird gekennzeichnet. Details:
[Konfiguration](CONFIGURATION.md).

## Entwürfe und konkurrierende Änderungen

| Datenart              | Verhalten                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Gespeicherte Notiz    | Serverpersistenz; Idempotenz schützt gegen doppelte Speicherung desselben Auftrags                            |
| KI-Auftrag            | Auftragsschlüssel und Statusabfrage ermöglichen Wiederaufnahme nach Unterbrechung                             |
| Dokumententwurf       | Serverseitiger Bearbeitungsstand und Konfliktprüfung vor Änderungen                                           |
| Private Demo-Eingabe  | Browserablage nach Benutzer, Praxis und Patient; nicht geräteübergreifend                                     |
| Private Pilot-Eingabe | Benutzergebundene Serverablage, Revisionen, Ablauf nach 24 Stunden ohne Änderung; Browser nur Arbeitsspeicher |
| Patientenstammdaten   | Änderungen benötigen `expectedVersion`; Konflikte liefern 409                                                 |

Ablauf, Offline-Verhalten und Whisper: [WORKFLOW-DEPLOYMENT.md](WORKFLOW-DEPLOYMENT.md).

## Audit und Löschung

Auditereignisse beschreiben Akteur, Aktion, Objektbezug, Organisation, Zeitpunkt und gegebenenfalls
Modell-/Promptmetadaten. Gesundheitsinhalte, API-Schlüssel und Prompttexte gehören nicht in diese Einträge.
Login-Namen und pseudonyme Referenzen können weiterhin personenbezogen sein.

Der organisationsweite Audit benötigt `AUDIT_READ`; Therapeuten und Mitarbeiter haben standardmäßig ihre
eigene Aktivitätsansicht. Schreibende Auditänderungen sind über die API gesperrt. Das ist keine
Unveränderlichkeitsgarantie gegen direkten Datenbankzugriff.

Die Patientenlöschung entfernt zugehörige Fachdaten und patientenbezogene Auditzeilen, hinterlässt einen
Lösch-Tombstone und berücksichtigt private Entwürfe sowie Portalbezüge. Aufbewahrung, Exporte und Backups
brauchen trotzdem eine abgestimmte Betriebsregel. Der klinische JSON-Export ist keine vollständige
datenschutzrechtliche Auskunft.

## Integrationen und Portal

Die [Integrationsübersicht](INTEGRATIONS.md) trennt vier Ebenen:

1. Sandbox-Aktionen ohne reale Buchungen oder Zahlungen.
2. Optionaler Referenzanbieter mit realen internen HTTP-Aufrufen, aber simulierten Fachaktionen.
3. Anbieter-Vorlagen als Einrichtungshilfe ohne automatische Verbindung.
4. Konkrete Adapter: Google Calendar lesend und signaturgeprüfte Ereignisannahme für Stripe, Cal.com und Svix
   im Arbeitsstand.

Das Portal verwendet separate Einladungen, Sitzungen und persönliche Freigaben. PDF/OCR benötigt den
Dokumentworker; KI-Zusammenfassungen benötigen zusätzliche Einwilligung und Quellenprüfung. Kein Import wird
automatisch zur freigegebenen Praxisdokumentation.

## Betrieb und Nachweis

Demo- und Pilotstack haben getrennte Betriebswege. Produktions-Startprüfungen verweigern unter anderem
Demo-Profil, Mock-Anbieter und ungeeignete Secrets; sie ersetzen keine Prüfung der tatsächlichen
Infrastruktur. Kubernetes-Manifeste sind Beispiele, keine betriebsbereite Installation.

- [Entwicklung](DEVELOPMENT.md): Tests und reproduzierbare lokale Umgebung.
- [Migrationen](MIGRATIONS.md): Schemaänderungen und historische Abweichungen.
- [Betrieb](OPERATIONS.md): Diagnose, Backup, Restore und Rollback.
- [Go-live](GO-LIVE.md): Verantwortlichkeiten und offene Freigaben.
