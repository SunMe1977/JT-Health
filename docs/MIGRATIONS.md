# Datenbankmigrationen

[Dokumentation](README.md) · [Betrieb](OPERATIONS.md) · [Restore-Protokoll](RESTORE-PROTOKOLL.md)

**Angewendete Migrationen nicht nachträglich ändern, umbenennen oder löschen.** Neue Schemaänderungen erhalten
eine neue, freie Versionsnummer. Eine abweichende Prüfsumme kann den Backendstart verhindern; eine erreichbare
statische Oberfläche sagt darüber nichts aus.

## Verzeichnisse und Profile

| Pfad                                                   | Inhalt                                              | Aktivierung                                                         |
| ------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------- |
| `backend/src/main/resources/db/migration`              | Schema und Referenzdaten                            | Reguläre Migrationen                                                |
| `backend/src/main/resources/db/demo`                   | Synthetische Organisationen, Benutzer und Fachdaten | Zusätzlich im Demo-Profil; Tests konfigurieren ihre Quellen separat |
| `backend/src/main/java/at/jtphysio/config/dbmigration` | Java-basierte Migrationen                           | Nach Flyway-Konfiguration und Klassenpfad                           |

Demo-Versionen wie `V4_1` sortieren sich hinter ihren Core-Pendants ein. Die nächste Nummer immer aus dem
tatsächlichen Checkout bestimmen, nicht aus einem alten Dokument übernehmen. Das Entfernen von `demo` aus der
Profilkonfiguration löscht keine bereits migrierten Demo-Daten.

## Neue Migration vorbereiten

1. Aktuelle SQL- und Java-Migrationen sowie offene Änderungen prüfen; eine eindeutige neue Version wählen.
2. Schemaänderung, Datenübernahme und Kompatibilität zur bisherigen Anwendung planen. Datenverlust und
   notwendige Wartungszeit ausdrücklich benennen.
3. Eine isolierte frische Datenbank und einen repräsentativen Upgradepfad mit synthetischen Daten prüfen.
4. Backendtests mit PostgreSQL sowie den Start ohne Demo-Profil prüfen. Demo- und Pilotprofile getrennt
   berücksichtigen.
5. Backup, Wiederherstellungsweg und Zielcommit vor einem Deployment festhalten.

Ein pauschales `docker compose down -v` ist keine Migrationsprüfung einer bestehenden Installation: Es löscht
die Volumes und umgeht gerade den zu prüfenden Upgradepfad.

## Validierungsfehler diagnostizieren

Zuerst Logs und Zielprojekt prüfen, danach die tatsächlich angewendete Historie lesen. Für die Demo:

```sh
docker compose logs --tail=100 backend
docker compose exec -T db psql -U jthealth -d jthealth \
  -c "SELECT installed_rank, version, description, script, checksum, success FROM flyway_schema_history ORDER BY installed_rank;"
```

Fehlende lokale Dateien, geänderte Prüfsummen, fehlgeschlagene Migrationen und eine abweichende Versionslinie
sind unterschiedliche Ursachen. Nicht automatisch dieselbe Reparatur anwenden. Bei laufenden Schreibzugriffen
für notwendige Eingriffe zuerst ein abgestimmtes Wartungsfenster herstellen.

## Historische Migrationslinie

Auf einer älteren Serverlinie waren die Inhalte der heutigen V27 als V22 und die Inhalte der heutigen V26 als
V23 angewendet worden. Die kanonische Folge im Repository lautet:

| Version | Zweck                             |
| ------- | --------------------------------- |
| V22     | Prompt-Mandantentrennung          |
| V23     | Java-Migration der Testfallkopien |
| V24     | Demo-Promptkatalog                |
| V25     | KI-Aufträge                       |
| V26     | Notiz-Idempotenz                  |
| V27     | Dokumententwurfsstand             |

Für **genau diesen bekannten Altstand** existiert
[reconcile-legacy-migrations.sql](../scripts/reconcile-legacy-migrations.sql). Nach geprüfter Sicherung und
Stoppen der Backend-Schreibzugriffe prüft es Beschreibungen, Dateinamen, Erfolg, Schema und bekannte
Prüfsummen. Es protokolliert die ursprünglichen Historienzeilen in `migration_lineage_audit` und ordnet nur
Versionsnummern/Dateinamen von V22 nach V27 sowie V23 nach V26 um. Unbekannte Stände werden abgewiesen;
wiederholte Ausführung soll keine zusätzliche Umordnung vornehmen.

Dieser spezielle Abgleich ist keine Erlaubnis, beliebige angewendete Migrationen umzubenennen. Er erfordert
vorherige Prüfung der exakten Zielhistorie. Kein pauschales `flyway repair` für diesen Fall verwenden.

Nach bestätigtem Abgleich kann ein einmaliger Start mit `FLYWAY_OUT_OF_ORDER=true` in der Demo die noch
fehlenden kanonischen V22–V25 nachholen. Anschließend ohne diese Überschreibung neu starten. Der Pilot
erzwingt normale Validierung und `out-of-order=false`; Altbestände nicht unkontrolliert in dessen Datenbank
übernehmen.

## Repair ist eine gezielte Ausnahme

Flyway-Repair korrigiert Migrationsmetadaten, führt aber nicht automatisch die fehlenden fachlichen
Schemaänderungen aus. Eine nach Repair erfolgreiche Validierung beweist deshalb keine richtige Datenstruktur.
Reparatur nur nach Ursachenklärung, Sicherung und bestätigtem Vorgehen; dieselbe Flyway-Version und dieselben
Migrationsquellen wie die Anwendung verwenden.

Der historische Ausfall vom 15.09.2026 entstand durch nachträglich verschobene bzw. umbenannte Migrationen.
Dieser Vorfall erklärt die Regel der unveränderlichen Historie, ist aber kein allgemein gültiges
Repair-Rezept. `start.sh --repair-flyway` ist ein vorhandenes Spezialwerkzeug mit festem Serverpfad, kein
Routinebefehl bei HTTP 502.

## Nach dem Eingriff

- Backend-Health und Anmeldung prüfen.
- Migrationshistorie mit erwartetem Zielstand abgleichen.
- Synthetische Patienten, Notizen und Dokumente auf erwartete Inhalte prüfen.
- Commit, Schemaeingriff, Backupreferenz, Ergebnis und verantwortliche Person protokollieren.
- Rollback nur mit zur Datenbank passender Anwendung durchführen; ein Imagewechsel setzt keine Migration
  zurück.
