# Technische Übergabe

[Dokumentation](README.md) · [Betrieb](OPERATIONS.md) · [Offene Freigaben](GO-LIVE.md)

Diese Übersicht dient der technischen Übernahme des JT-Health-Prototyps. Sie ordnet Code, Dokumentation,
Dienste und Zugänge. Sie bestätigt keine Repository-Berechtigung, keinen Live-Deploymentstand und keine
Freigabe für echte Patientendaten.

## 1. Übergabestand festhalten

| Bestandteil        | Zu erfassender Nachweis                                                           |
| ------------------ | --------------------------------------------------------------------------------- |
| Repository         | `https://github.com/SunMe1977/JT-Health`, Eigentümer und vorgesehener Übernehmer  |
| Code               | Branch, vollständiger Commit-Hash, Tag falls vorhanden                            |
| Lokale Ergänzungen | Ausgabe von `git status --short`; geprüfter Commit oder separat übergebener Patch |
| Prüfungen          | CI-/Security-Läufe und lokale Ergebnisse für genau diesen Stand                   |
| Deployment         | Host, Compose-Projekt, verwendete Dateien, Backend-/Frontend-Images               |
| Frontend           | `/version.json`; Quellhash ist nicht automatisch ein Git-Commit                   |
| Daten              | Backupzeitpunkt, Dump und Sidecars, Restore-Protokoll                             |
| Zugriff            | Übernehmer kann klonen, benötigte Branches sehen und vereinbarte Rechte ausüben   |

Die Dokumentationsdurchsicht am 24.10.2026 fand lokal Commit `9649f58` vom 05.10.2026 sowie nicht eingecheckte
Integrationsänderungen, insbesondere Google Calendar und Provider-Ereignisse. Das ist eine Momentaufnahme,
kein dauerhaft gültiger Releasebezeichner. Bei Übergabe neu erfassen und den vollständigen Stand abgleichen.

Ein Repository-Link beweist keine fortbestehende Einladung oder Berechtigung. Zugriff mit dem tatsächlichen
Konto des Übernehmers prüfen; Kontoinhaberschaft und Rechte gesondert protokollieren.

## 2. Funktionsumfang und Dokumentation

| Thema                                     | Maßgeblicher Einstieg                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| Fachablauf, Rollen, Notizen und Freigaben | [Benutzerhandbuch](benutzerhandbuch.md), [Review](REVIEW.md)                                |
| Lokaler Start und Tests                   | [README](../README.md), [Entwicklung](DEVELOPMENT.md)                                       |
| Dienste, Profile und API-Zugänge          | [Konfiguration](CONFIGURATION.md)                                                           |
| Architektur und Grenzen                   | [Technische Architektur](technical-architecture.md), [Sicherheit](security-architecture.md) |
| Rechte und individuelle Abweichungen      | [Berechtigungen](SECURITY-PERMISSIONS.md)                                                   |
| Deployment und Wiederherstellung          | [Betrieb](OPERATIONS.md), [Migrationen](MIGRATIONS.md), [Restore](RESTORE-PROTOKOLL.md)     |
| Pilotkandidat und Freigaben               | [Pilot](PILOT.md), [Go-live](GO-LIVE.md)                                                    |
| Portal und Schnittstellen                 | [Integrationen](INTEGRATIONS.md) und dort verlinkte Adapter                                 |

Die früher hier wiederholten Testzahlen und Architekturstände sind kein aktueller Nachweis. Neue Übergaben
verwenden die Ergebnisse des tatsächlich übergebenen Commits; historische Pilotprüfungen bleiben in den
datierten Pilotunterlagen erhalten.

## 3. Laufzeit und benötigte Zugänge

Nach Betreiberangabe vom 24.10.2026 läuft die Demo bei RackNerd in New York unter
<https://jt-health.diskraptor.com>. Die folgende Liste beschreibt benötigte Zuständigkeiten; tatsächliche
Kontoinhaber, Rechnungen und aktive Konfigurationen sind noch einzutragen.

| Zugang / Dienst          | Zweck                                              | Für die Übergabe klären                                                 |
| ------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------- |
| GitHub                   | Code und CI                                        | Eigentümer, persönliche Rechte, Branches und vollständiger Stand        |
| RackNerd / Server / SSH  | Hostbetrieb und Docker                             | Kontoinhaber, Administration, laufende Kosten und Wiederherstellungsweg |
| Domain / DNS / TLS-Proxy | Öffentliche Adresse und HTTPS                      | Wer kann DNS und Proxy ändern, wie werden Zertifikate erneuert?         |
| Anwendungsadministration | Benutzer, Rechte, Freigaben                        | Persönlicher Adminzugang; im Pilot MFA sicher provisionieren            |
| PostgreSQL               | Persistente Fachdaten                              | Geschützte Konfiguration, Sicherung und Restore-Nachweis                |
| Kilo oder DeepSeek       | Externe Dokumentations-KI                          | Aktiver Anbieter, Modell, Key-Inhaber, Budget und Verträge              |
| Whisper                  | Spracheingabe auf dem eigenen Server               | Dienstzustand, Modellvolume, Ressourcen; kein OpenAI-Key nötig          |
| Backupziel / Alarmziel   | Wiederanlauf und Ausfallmeldung                    | Getrennte Konten, Schlüssel, Empfänger und überprüfter Zeitplan         |
| Optionale Integrationen  | Google, Event-Empfänger, Referenzanbieter, PDF/OCR | Nur tatsächlich aktivierte Dienste und deren Secrets übergeben          |

Geheime Werte über einen geschützten Tresor oder einen vereinbarten sicheren Übergabeweg übertragen. In
E-Mail, Repository und Übergabeprotokoll nur Zweck, Variablenname, Zuständigkeit und Speicherort festhalten.

## 4. Entwicklungssitz und API-Abhängigkeiten

Der ChatGPT-/Codex-Sitz ist ein Entwicklungswerkzeug. Die Anwendung meldet sich damit nicht an. Sein Entfernen
oder Neuzuweisen ist getrennt von den folgenden Laufzeitabhängigkeiten zu entscheiden:

- **Kilo / DeepSeek:** serverseitige API-Schlüssel. Die Adminoberfläche wählt angebotene Kilo-Modelle; sie
  ersetzt keine Anbieterzugänge. `DEEPSEEK_CREDITS_EXHAUSTED` ist ein Konfigurationshinweis, keine
  Guthabenabfrage.
- **Whisper:** eigener Container mit faster-whisper und Modelldateien. Keine kostenpflichtige
  OpenAI-Transkriptions-API im implementierten Pfad. Serverressourcen und Hosting bleiben erforderlich.
- **Browser-Spracherkennung:** eigenständige Browserfunktion; deren mögliche externe Verarbeitung nicht mit
  Whisper gleichsetzen.
- **PDF/OCR und Referenzanbieter:** optionale selbst gehostete Dienste mit eigenen internen Schlüsseln.
- **Google und Webhook-Anbieter:** optionale externe Konten mit gesonderter Konfiguration und Abnahme.

Vor dem Abschalten eines API-Kontos den aktiven Provider und alle betroffenen Umgebungen prüfen. Ein
Free-Modellname ist keine Zusage dauerhaft kostenfreien Betriebs.

## 5. Offene Aufgaben in sinnvoller Reihenfolge

1. **Übergabe vervollständigen:** lokalen Arbeitsstand konsolidieren, Repository-Zugriff prüfen, Commit und
   Deployment zuordnen.
2. **Fachliches Feedback einholen:** [Review-Drehbuch](REVIEW.md) mit synthetischen Fällen durchführen;
   Änderungen nach Auswirkung und Priorität festhalten.
3. **Betrieb verifizieren:** aktive Dienste, API-Anbieter, Backups, Restore und Alarmierung am Ziel
   nachweisen.
4. **Betreiberdaten klären:** `frontend/src/legal.ts` enthält Demoangaben. Verantwortliche Firma/Praxis,
   Anschrift, Kontakt, Datenschutzkontakt und gegebenenfalls Berufs-/Aufsichtsangaben vom Betreiber erhalten.
   Die vollständigen Texte fachlich prüfen lassen.
5. **Pilotfreigaben einholen:** Hosting-/KI-Datenflüsse, Verträge, Sicherheit und fachliche Eignung nach
   [GO-LIVE.md](GO-LIVE.md).
6. **Weiterentwicklung vereinbaren:** Umfang, Finanzierung, Vergütung und Betriebsverantwortung getrennt vom
   technischen Übergabenachweis festlegen.

## 6. Abnahmeprotokoll

- [ ] Übergebener Commit und lokale Ergänzungen vollständig erfasst.
- [ ] Übernehmer hat Repository- und vereinbarte Betriebsrechte praktisch geprüft.
- [ ] Synthetischer Fachablauf und Fehlerfälle gemeinsam durchgespielt.
- [ ] API-/Entwicklungszugänge und laufende Kosten getrennt zugeordnet.
- [ ] Backup, Sidecars, Schlüsselzugang und Restore-Nachweis verfügbar.
- [ ] Offene Punkte mit verantwortlicher Person und nächstem Schritt dokumentiert.
- [ ] Pilotfreigaben als offen belassen, soweit kein gesonderter Nachweis vorliegt.

Protokollfelder: Datum, übergebende Person, übernehmende Person, Commit, Umgebung, Nachweislinks,
Einschränkungen und Ergebnis. Keine Passwörter oder Schlüsselwerte eintragen.
