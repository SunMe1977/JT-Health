# Review-Drehbuch: JT-Health PoC-Demo (ca. 30 Min)

Ziel: Kaufmaennisch-fachliches Review des PoC — was funktioniert, wo die
Grenzen liegen, was ein Pilot braucht. Kein Abnahmetest, keine
Zertifizierungsaussage (s. PoC-Grenzen, `docs/technical-architecture.md` §8).

## Vorbereitung (5 Min vorher)

1. Stack frisch starten (saubere Demo-Daten, keine Reste frueherer Klicks):
   `make demo-reset` — wartet automatisch auf Backend-Health.
2. Browser-Fenster: Frontend `http://localhost:5173` (Demo-Profil
   `postgres,demo`, bekannte Demo-Passwoerter — nie Produktion).
3. Zweiter Tab (optional): Backend-Health `http://localhost:8095/actuator/health`.
4. Demo-Logins bereitlegen:
   - `therapeut` / `fz=yyXBVTQgikjfBE=` (Fachablauf)
   - `admin` / `ai$7XeL$PWXsLcuPDM` (Admin-Bereich, Einstellungen)

## Ablauf (ca. 20 Min)

| # | Zeit | Station | Zeigen | Erwartetes Ergebnis |
|---|------|---------|--------|---------------------|
| 1 | 2′ | Einstieg | Login als `therapeut`; Rollen-Leiste, Tagesablauf, Praxis-Puls | Sitzung ohne Token-Hantierung (Cookie-only JWT); Dashboard-Kennzahlen |
| 2 | 2′ | Patienten | Suche „Lukas“, Patienten-Cards, Details → Verlauf | Stammdaten + Termine + Notizen je Patient |
| 3 | 5′ | KI-Entwurf | Lukas Berger → Dokumentation: Notizen eingeben → „Dokumentationsentwurf erstellen“ (Mock-Provider) → Struktur-Check/Vergleich → Freigeben | Entwurf mit 4er-Struktur, Freigabe nur menschlich (HITL), Badge „Freigegeben“ |
| 4 | 4′ | Audit Log | Filter „therapeut“, Aktions-Filter „Freigegeben“, CSV-Export | Eintraege mit `Patient #ID` statt Klarnamen (Datensparsamkeit); Export-Hinweis (max. 5000 Zeilen) |
| 5 | 3′ | Einstellungen/Admin (als `admin`) | Profil, KI-Verarbeitung, Consent-Schalter, Provider-Auswahl | Externe KI nur mit Consent, sonst 403; Mock-Kennzeichnung im Audit |
| 6 | 4′ | Sicherheit im Schnelldurchlauf | Rollenwechsel (`mitarbeiter` sieht kein Audit; Therapeut kein Admin), Logout → geschuetzte Seite leitet auf Login | RBAC/ABAC + Tenant-Trennung erlebbar |

## Sprechen, nicht klicken (2 Min)

- Rate-Limit (Login/Refresh/Passwort, je eigener Bucket), Security-Header,
  CORS/Origin-Checks, Cookie-Flags — per Tests belegt (`SecurityHeadersTest`,
  `RateLimitApiTest`), Details `docs/security-architecture.md`.
- Paginierte Listen (Audit, Patienten) mit serverseitiger Suche.
- Backup (`scripts/backup.sh`) + Restore-Pruefmodus (`scripts/restore.sh`).

## Ausschluesse (explizit sagen, 1 Min)

Kein Produktivbetrieb, keine MDR-/DSGVO-Konformitaetserklaerung, kein
Medizinprodukt, keine Zertifizierungsreife. Pilot-Voraussetzungen stehen in
`docs/technical-architecture.md` (§7 OFFEN-Liste) — das ist die Roadmap,
kein Mangelversteck.

## GitHub-Zugang (fuer technische Reviewer)

- Branch mit CI-gruenem Stand nennen; CI: Backend-Tests, Frontend-Build +
  `npm audit`, E2E (2 Shards, Playwright).
- Einstiegspunkte: `README.md`, `docs/technical-architecture.md`,
  `docs/security-architecture.md`, `docs/benutzerhandbuch.md`.
- Architektur-Spaziergang (10 Min, optional): `SecurityConfig` →
  `AuthCookies`/`AuthRateLimitFilter` → `AuditLogService` (ID statt Namen) →
  `PatientPurgeService` (Tombstone).
