# Datenbank-Migrationen (Flyway) — Regeln

## Goldene Regel

**Eine einmal angewendete Migration wird nie geändert, umbenannt oder gelöscht.**
Nur neue Dateien mit der nächsten freien Versionsnummer hinzufügen.
Verstoß = Backend startet nicht mehr (`FlywayValidateException` → HTTP 502,
siehe Vorfall 15.09.2026 unten).

## Verzeichnisstruktur

- `backend/src/main/resources/db/migration` — Schema + secrelose Referenzdaten.
  Läuft in **jedem** Profil (auch Produktion).
- `backend/src/main/resources/db/demo` — Demo-Organisationen, Demo-Benutzer,
  synthetische Patienten/Dokumente/Audit-Seeds. Läuft **nur** mit Profil `demo`
  (`application-test.yml` und CI-E2E binden beide Verzeichnisse ein).
- Demo-Versionen (`V4_1`, `V6_1`, …) sortieren sich hinter ihren Core-Pendants
  ein und dürfen nie Annahmen über Core-Objekte außerhalb ihres Profils machen.

## Warum (Vorfall 15.09.2026)

Commit `5114424` verschob `V2`/`V5`/`V13` nach `db/demo`, Commit `8a7123d`
benannte `V3`/`V4` um und fasste `V6` an. Die Produktions-DB hatte die alten
Stände bereits angewendet → Validierung schlug fehl (fehlende Checksums,
„applied migration not resolved locally“) → Spring-Context startete nicht →
alle `/api/*`-Requests antworteten 502, nur das Frontend (statisch) lief noch.
Behoben per `flyway repair` (Metadaten angleichen, keine Datenänderung).

## Neue Migration schreiben (Checkliste)

1. Nächste freie Nummer wählen (`V14`, …), existierende Dateien nicht anfassen.
2. Nur idempotente, abwärtskompatible DDL (kein DROP ohne Ersatzmigration).
3. Lokal gegen frische DB testen: `docker compose down -v && docker compose up -d --build`,
   Backend muss `Started JTHealthApplication` loggen.
4. CI fährt zusätzlich den Prod-Profil-Smoke-Job (`postgres` ohne `demo`) —
   schlägt er fehl, ist die Migration das Problem, nicht das Profil.

## Reparatur (nur mit Freigabe, nie blind)

```bash
# 1. Crash-Loop stoppen
docker compose stop backend
# 2. History pruefen
docker exec jt-health-postgres psql -U jthealth -d jthealth \
  -c "SELECT version, description, checksum, success FROM flyway_schema_history ORDER BY installed_rank;"
# 3. Repair mit offizieller Flyway-Version aus dem Spring-Boot-Parent (derzeit 11)
docker run --rm --network jt-health_default \
  -v "$PWD/backend/src/main/resources/db/migration:/flyway/sql:ro" \
  flyway/flyway:11 \
  -url=jdbc:postgresql://db:5432/jthealth -user=jthealth -password="$DB_PASSWORD" \
  -defaultSchema=public repair
# 4. Backend starten, Start abwarten, pruefen:
#    curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8095/api/auth/me  # erwartet 401
```

`repair` gleicht nur Metadaten an (Checksums, als gelöscht markieren) und
ändert **keine** Nutzdaten. Ein Schema-Reset (`down -v`) ist auf Produktion
verboten — nur mit ausdrücklicher Freigabe und verifiziertem Backup.
