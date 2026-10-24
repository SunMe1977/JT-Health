# Dokumentation

[Zur Projektübersicht](../README.md)

Die Dokumentation führt vom ersten Demo-Start bis zur technischen Übergabe. Sie beschreibt den
Repository-Arbeitsstand; ein implementierter Dienst ist damit noch nicht auf einem Server aktiviert oder
fachlich freigegeben.

## Der passende Einstieg

| Ziel                      | Zuerst lesen                                     | Danach                                                                      |
| ------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- |
| Anwendung ausprobieren    | [Schnellstart](../README.md#demo-lokal-starten)  | [Benutzerhandbuch](benutzerhandbuch.md)                                     |
| Funktionen beurteilen     | [Review-Drehbuch](REVIEW.md)                     | [Offene Freigaben](GO-LIVE.md)                                              |
| Lokal entwickeln          | [Entwicklung und Tests](DEVELOPMENT.md)          | [Konfiguration](CONFIGURATION.md), [Architektur](technical-architecture.md) |
| Demo betreiben            | [Betrieb](OPERATIONS.md)                         | [Migrationen](MIGRATIONS.md), [Restore-Protokoll](RESTORE-PROTOKOLL.md)     |
| Pilot vorbereiten         | [Pilotanleitung](PILOT.md)                       | [Go-live-Matrix](GO-LIVE.md)                                                |
| Projekt übernehmen        | [Technische Übergabe](QME-TECHNICAL-HANDOVER.md) | [Sicherheitsarchitektur](security-architecture.md)                          |
| Schnittstellen beurteilen | [Integration Studio](INTEGRATIONS.md)            | Anbieter- und Portalunterlagen unten                                        |

## Anwendung und fachliche Prüfung

- [Benutzerhandbuch](benutzerhandbuch.md): Anmeldung, Rollen, Notizen, KI-Prüfung und Fehlerhilfe.
- [Review-Drehbuch](REVIEW.md): Demo-Ablauf und strukturierte Änderungsvorschläge.
- [Notiz- und Dokumentationsworkflow](WORKFLOW-DEPLOYMENT.md): Entwurfspeicherung, Wiederaufnahme, Whisper und
  Frontend-Deployment.

## Entwicklung und Sicherheit

- [Entwicklung und Tests](DEVELOPMENT.md): lokale Umgebung, Testarten und belastbare Nachweise.
- [Konfiguration](CONFIGURATION.md): Profile, Ports, Provider und optionale Dienste.
- [Technische Architektur](technical-architecture.md): Bausteine, Datenflüsse und Quellcode-Einstiege.
- [Sicherheitsarchitektur](security-architecture.md): Vertrauensgrenzen, Kontrollen und Restrisiken.
- [Berechtigungen](SECURITY-PERMISSIONS.md): Rollenmatrix, individuelle Overrides und serverseitige Prüfung.
- [Migrationen](MIGRATIONS.md): unveränderliche Migrationshistorie und Umgang mit Altständen.

## Betrieb und Übergabe

- [Betriebsanleitung](OPERATIONS.md): Diagnose, Deployment, Backup und Wiederherstellung.
- [Pilotkandidat](PILOT.md): isolierter Stack, MFA, Release-Gates und Einrichtung.
- [Go-live-Matrix](GO-LIVE.md): umgesetzte Bausteine, offene Freigaben und historische Prüfungen.
- [Restore-Protokoll](RESTORE-PROTOKOLL.md): ausfüllbare Nachweise und Grenzen des Scratch-Restores.
- [Technische Übergabe](QME-TECHNICAL-HANDOVER.md): Codeumfang, Zugriffe, Dienste und Zuständigkeiten.
- [Kubernetes-Beispiele](../kubernetes/README.md): alternative Infrastrukturvorlagen und deren Grenzen.

## Integrationen und Patientenportal

- [Integration Studio](INTEGRATIONS.md): Sandbox-API, Patientenportal und FHIR-Textaustausch.
- [Referenzanbieter und PDF/OCR](REFERENCE-PROVIDER.md): simuliertes OAuth, lokale Dokumentverarbeitung und
  Quellenprüfung.
- [Anbietervorlagen](PROVIDER-PRESETS.md): Katalog und Unterscheidung zwischen Vorlage und Verbindung.
- [Google Calendar](GOOGLE-CALENDAR.md): lesender OAuth-Adapter und Benachrichtigungskanäle.
- [Anbieterereignisse](PROVIDER-EVENTS.md): signaturgeprüfter Empfang für Stripe, Cal.com und Svix.

## Wie Statusangaben zu lesen sind

| Aussage              | Bedeutung                                                                |
| -------------------- | ------------------------------------------------------------------------ |
| Im Code vorhanden    | Im Checkout implementiert; keine Aussage über CI oder Deployment         |
| Technisch geprüft    | Mit Datum, Commit, Umgebung und konkretem Prüfumfang belastbar           |
| Aktiviert            | Für eine bezeichnete Laufzeitumgebung konfiguriert und dort nachgewiesen |
| Fachlich freigegeben | Durch zuständige Personen für einen bezeichneten Einsatz dokumentiert    |
| Offen                | Voraussetzung oder Nachweis fehlt                                        |

## Dokumentation pflegen

1. Verhaltensänderungen zusammen mit dem Code dokumentieren. Defaults in Compose, Spring-Konfiguration und
   Tests prüfen.
2. Bedienung im Handbuch und technische Details in den Fachseiten halten. Aus der README verlinken, statt
   lange Abschnitte zu duplizieren.
3. Bestehende Dateinamen erhalten, damit Übergabelinks weiter funktionieren.
4. Testzahlen und Betriebsnachweise mit Datum und Commit versehen. Historische Ergebnisse nicht als aktuelle
   Prüfung darstellen.
5. Keine Secrets, Patientendaten oder individuellen Passwörter in Beispiele aufnehmen.
6. Bei Übergaben lokale Änderungen, Remote-Commit und laufende Images getrennt erfassen.
