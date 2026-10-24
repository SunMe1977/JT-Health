# Restore Protokoll

[Dokumentation](README.md) · [Betrieb](OPERATIONS.md) · [Pilot](PILOT.md)

Diese Vorlage dokumentiert eine Wiederherstellungsprüfung. Ein Scratch-Restore, ein Offsite-Transfer und der
vollständige Wiederanlauf auf einem Ersatzserver sind unterschiedliche Nachweise. Die Felder bleiben bis zur
tatsächlichen Prüfung offen.

## Prüfumfang und Identität

| Feld                                    | Eintrag                              |
| --------------------------------------- | ------------------------------------ |
| Datum und verantwortliche Person        |                                      |
| Umgebung / Compose-Projekt              |                                      |
| Commit / Pilotmanifest                  |                                      |
| Sicherungsdatei und Sicherungszeitpunkt |                                      |
| Ablage lokal / Offsite                  |                                      |
| Prüfung                                 | Scratch-Restore / Ersatzserver-Probe |
| Beginn / Ende / Dauer                   |                                      |
| Vereinbartes RPO / RTO                  |                                      |
| Ergebnis und Nachweislink               |                                      |

RPO bezeichnet den tolerierten Datenverlust in Zeit, RTO die angestrebte Wiederherstellungszeit. Beides muss
vereinbart und anhand des vorgesehenen Betriebs gemessen werden.

## Vor der Prüfung

- [ ] Richtiges Zielprojekt und zum Dump passende Anwendungsversion bestätigt.
- [ ] Dump, `.sha256` und bei verschlüsselten aktuellen Sicherungen `.hmac` vorhanden.
- [ ] Schlüssel über geschützten Weg verfügbar; keine geheimen Werte im Protokoll.
- [ ] Für Pilot: verschlüsseltes, authentifiziertes Backup und Offsite-Nachweis vorhanden.
- [ ] Datenumfang und zulässige Vergleichsbasis festgelegt.

## Scratch Restore

Demo: `bash scripts/restore.sh <dumpfile>` ohne `--force` verwenden. Für Pilot den vollständigen
`pilot-release.py restore-check`-Aufruf aus der [Betriebsanleitung](OPERATIONS.md#backup-und-restore-im-pilot)
nutzen.

Das Skript stellt in `restorecheck_*` wieder her, gibt Kennzahlen aus und entfernt die temporäre Datenbank. Es
prüft Wiederherstellungsfehler, **erzwingt aber keinen automatischen Gleichstand der Kennzahlen**. Zwischen
Backup und Prüfung neu angelegte Daten können Unterschiede erklären. Drei gleiche Zahlen allein beweisen keine
vollständige Inhaltsgleichheit.

| Kennzahl    | Aktuelle DB | Wiederhergestellter Dump | Erwartung / Erklärung |
| ----------- | ----------- | ------------------------ | --------------------- |
| `app_user`  |             |                          |                       |
| `patient`   |             |                          |                       |
| `audit_log` |             |                          |                       |

- [ ] Exitcode und vollständiges Prüfergebnis erfasst.
- [ ] Kennzahlen manuell beurteilt und Abweichungen erklärt.
- [ ] Temporäre Datenbank entfernt.
- [ ] Abweichungen mit verantwortlicher Person und nächstem Schritt festgehalten.

## Ersatzserver Probe

Der Scratch-Test schaltet die Anwendung nicht auf die restaurierte Datenbank um. Ein Login gegen die bisherige
laufende Anwendung bestätigt daher nicht die Funktion des Restores.

- [ ] Separate Zielinstanz mit passendem Release aufgebaut.
- [ ] Sicherung einschließlich benötigter Konfiguration sicher wiederhergestellt.
- [ ] Anmeldung/MFA, Patientenliste und synthetischer Dokumentationsablauf auf dem **restaurierten Ziel**
      geprüft.
- [ ] Weitere relevante Daten und aktivierte Integrationen kontrolliert.
- [ ] Tatsächliche Wiederherstellungsdauer und Datenstand mit RPO/RTO verglichen.
- [ ] Umschalt- und Rückkehrverfahren dokumentiert, ohne ungeplante Live-Umschaltung.

## Betrieb danach

Im Pilot sind tägliche Offsite-Backups und wöchentliche Scratch-Prüfungen vorgesehen. Eine vollständige
Ersatzserver-Probe ist vor Freigabe und danach nach vereinbartem Zeitplan erforderlich. Vorlage und Skript
allein aktivieren keine Timer oder Alarmierung.

`--force` ersetzt die Zieldatenbank und gehört nur in einen ausdrücklich geplanten Wiederherstellungsvorgang.
Lokale Rotation von standardmäßig 14 Dumps ist keine vollständige Aufbewahrungs- oder Offsite-Löschregel.
Benötigte alte Backup-Schlüssel bis zum Ende der entsprechenden Sicherungsaufbewahrung sicher verfügbar
halten.
