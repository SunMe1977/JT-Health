# JT Health – Benutzerhandbuch (Prototyp, Stand September 2026)

Kurzanleitung für Therapeut:innen, Mitarbeiter:innen und Admins. Technischer
Betrieb: siehe README.md.

## 1. Anmeldung

- URL des Praxis-Servers öffnen, mit Benutzername + Passwort anmelden.
- Bei dreimaliger Falscheingabe kurz warten (Schutz vor Rate-Versuchen).
- Nach Arbeitsende oben rechts über **Abmelden** ausloggen – besonders an
  gemeinsam genutzten Praxis-PCs.

## 2. Therapeut:in – Dokumentations-Workflow

1. **Dashboard**: Tagesübersicht (Termine heute, offene Entwürfe, Praxis-Puls).
2. **Patienten**: Patient suchen oder neu anlegen → **Details** öffnen.
3. Tab **Dokumentation**: Behandlungsnotizen in das Feld eingeben (z. B.
   Befund, Massnahmen, Verlauf) → **Dokumentationsentwurf erstellen**.
4. Der strukturierte Entwurf zeigt Befund, Behandlung, Verlauf, Empfehlung.
   **Jeder Entwurf muss fachlich geprüft werden.**
5. **Freigeben** (oder Ablehnen mit Begründung). Freigegebene Dokumente sind
   abgeschlossen und können nicht mehr verändert werden.
6. **AI Dokumentation**: offene Entwürfe aller Patienten im Überblick.
7. **Arztbrief/Kommunikation**: aus freigegebener Dokumentation erzeugen,
   prüfen, freigeben, versenden.

## 3. Mitarbeiter:in

- Patienten- und Termindaten pflegen, Notizen anlegen.
- Kein Zugriff auf Audit-Log und KI-Funktionen (Rollenkonzept).

## 4. Admin

- **Admin → Benutzer**: Benutzer anlegen (Rolle wählen, Startpasswort min.
  8 Zeichen), aktivieren/deaktivieren, Rolle ändern, Passwort zurücksetzen.
  Deaktivierte Konten können sich sofort nicht mehr anmelden. Es gibt kein
  Löschen von Konten (Nachvollziehbarkeit); stattdessen deaktivieren.
- **Admin → AI-Provider/Modelle**: Kilo-Modell wählen und speichern
  (gilt nach Reload weiter).
- **Admin → Prompt-Evaluierung & Regression**: Regression gegen alle
  Testfälle ausführen; FAIL-Einträge prüfen (Meldung/Vorschlag aufklappen),
  ggf. Testfall-Marker anpassen und erneut ausführen.
- **Audit Log**: alle Aktionen filtern, per CSV exportieren. Einträge sind
  unveränderbar (append-only).
- **Einstellungen → KI-Verarbeitung**: Einwilligung zur externen
  KI-Verarbeitung pro Mandant einholen und dokumentieren. Ohne Einwilligung
  nur Mock-Provider verwenden.

## 5. Datenschutz im Alltag

- Keine Klarnamen in Freitexten an die KI, die nicht nötig sind (Eingaben
  werden pseudonymisiert übertragen, aber sparsame Eingaben bleiben Pflicht).
- Patientendaten nur für Behandlungszwecke öffnen (Audit-Log protokolliert
  jeden Zugriff).
- **Patienten-Daten löschen (DSGVO)**: Patientendetail → Purge-Funktion.
  Personenbezogene Inhalte werden entfernt, der Audit-Nachweis bleibt.

## 6. Wenn etwas nicht geht

- „Ungültige Anmeldedaten": Caps-Lock prüfen, sonst Admin um
  Passwort-Reset bitten.
- „Sitzung abgelaufen": neu anmelden (Sitzungen laufen aus
  Sicherheitsgründen ab).
- Eigene Rolle ändern kann nur ein Admin (Einstellungen → Hinweis).

## 7. Inbetriebnahme-Checkliste (vor Pilot/Produktion)

- [ ] `frontend/src/legal.ts` mit echten Betreiberdaten füllen (Impressum,
      Datenschutz finalisieren lassen).
- [ ] Ohne Demo-Profil starten (`SPRING_PROFILES_ACTIVE=postgres`) und
      `BOOTSTRAP_ADMIN_PASSWORD` setzen; Demo-Konten existieren dann nicht.
- [ ] Datenbank-Backup eingerichtet und Restore getestet (siehe README).
- [ ] Starkes `JWT_SECRET` (≥ 32 Zeichen, zufällig) gesetzt.
- [ ] KI-Provider + Einwilligung je Mandant dokumentiert.
