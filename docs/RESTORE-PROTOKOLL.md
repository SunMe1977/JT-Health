# Backup/Restore-Betreibercheckliste (quartalsweise)

Werkzeuge: `scripts/backup.sh` (Dump + Pruefsumme + Rotation),
`scripts/restore.sh` (Pruefmodus = Scratch-DB + Kennzahlenvergleich).
Details s. `README.md` („Backup & Restore“).

## Quartalsweiser Restore-Nachweis (Pflicht vor Pilot, empfohlen danach)

- [ ] Neuestes Backup bestimmen (`ls -1t backups/jthealth-*.dump | head -1`).
- [ ] `.sha256`-Sidecar vorhanden und gueltig (`sha256sum -c`).
- [ ] Pruef-Restore laufen lassen: `./scripts/restore.sh <dumpfile>`
      (KEIN `--force` — stellt nur in Scratch-DB `restorecheck` wieder her).
- [ ] Kennzahlenvergleich protokollieren (aus der Skript-Ausgabe):

| Kennzahl | Produktiv-DB | Restore (restorecheck) | plausibel? |
|----------|--------------|------------------------|------------|
| `app_user` | | | ☐ |
| `patient` | | | ☐ |
| `audit_log` | | | ☐ |

- [ ] Smoke-Test nach Pruef-Restore: Backend-Health `GET /actuator/health` = 200,
      Login als Therapeut moeglich, Patientenliste lesbar.
- [ ] Protokoll ablegen (Datum, Verantwortlich, Dump-Datei, Ergebnis) —
      z.B. als Kommentar im Betriebstagebuch oder Ticket.
- [ ] Bei Abweichung: kein `--force`-Restore ohne Ursachen Klaerung;
      Eskalation an Tech-Lead.

## Regeln (nicht verhandelbar)

1. Echter Restore (`--force`) NUR mit bestaetigtem Backup + Freigabe;
   stoppt das Backend und loescht die Produktiv-DB.
2. Backups enthalten Patientendaten: Ablage verschluesselt + zugriffs-
   beschraenkt (Offsite-Verschlüsselung und HMAC sind implementiert; Einrichtung und Betriebsnachweis siehe PILOT.md).
3. Aufbewahrung: Rotation haelt 14 Dumps (`BACKUP_KEEP_COUNT`); fachliche
   Aufbewahrungsfristen (Audit!) separat klaeren — unabhaengig vom Dump-Alter.
