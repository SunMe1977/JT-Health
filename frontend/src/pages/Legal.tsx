import { Link } from 'react-router-dom'
import { LEGAL } from '../legal'
import { Icon } from '../ui'

export function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-wrap">
      <div className="card" style={{ maxWidth: 720 }}>
        {children}
        <div className="row" style={{ marginTop: 16 }}>
          <Link className="link-btn" to="/login">
            ← Zur Anmeldung
          </Link>
        </div>
      </div>
    </div>
  )
}

function PlaceholderNote() {
  return (
    <div className="card" role="note" style={{ borderLeft: '4px solid var(--warning, #f59e0b)' }}>
      <b>Vorlage – vor Pilotbetrieb ausfuellen</b>
      <p className="muted" style={{ marginBottom: 0 }}>
        Eckige Klammern markieren Betreiberdaten (Name, Adresse, Kontakt). Siehe{' '}
        <code>frontend/src/legal.ts</code>.
      </p>
    </div>
  )
}

export function Impressum() {
  return (
    <>
      <h2>
        <Icon name="doc" />
        Impressum
      </h2>
      <p className="muted">Diensteanbieter im Sinne von § 5 DDG.</p>
      <div className="card">
        <p>
          {LEGAL.praxisName}
          <br />
          {LEGAL.inhaber}
          <br />
          {LEGAL.strasse}
          <br />
          {LEGAL.plzOrt}
        </p>
        <p>
          Telefon: {LEGAL.telefon}
          <br />
          E-Mail: {LEGAL.email}
        </p>
        <p>
          Aufsichtsbehörde: {LEGAL.aufsichtsbehoerde}
          <br />
          Berufsrecht: {LEGAL.berufsrecht}
        </p>
      </div>
      <PlaceholderNote />
      <div className="row" style={{ marginTop: 16 }}>
        <Link className="link-btn" to="/datenschutz">
          Weiter zur Datenschutzerklärung →
        </Link>
      </div>
    </>
  )
}

export function Datenschutz() {
  return (
    <>
      <h2>
        <Icon name="shield" />
        Datenschutzerklärung (Kurzfassung für die Testphase)
      </h2>
      <p className="muted">
        Diese Kurzfassung beschreibt die Datenverarbeitung des JT-Health-Prototyps. Sie ersetzt keine
        Rechtsberatung und ist vor Pilotbetrieb zu finalisieren.
      </p>
      <div className="card">
        <h3>1. Verantwortliche Stelle</h3>
        <p>
          {LEGAL.praxisName}, {LEGAL.strasse}, {LEGAL.plzOrt} – Kontakt: {LEGAL.email}. Datenschutz:{' '}
          {LEGAL.datenschutzKontakt}
        </p>
        <h3>2. Wozu dieses System dient</h3>
        <p>
          Dokumentationsunterstützung für Therapiepraxen: Patienten- und Termindaten verwalten,
          Behandlungsnotizen erfassen, KI-gestützte Dokumentationsentwürfe erstellen und fachlich freigeben.
          Jeder Entwurf braucht eine menschliche Freigabe.
        </p>
        <h3>3. Welche Daten verarbeitet werden</h3>
        <ul>
          <li>Patientenstammdaten, Termine, Notizen, Dokumente (Freigabestatus inkl. Prüfer).</li>
          <li>Benutzerkonten (Name, Rolle) und Anmelde-Sitzungen (HttpOnly-Cookies).</li>
          <li>
            Audit-Log: Wer hat wann was getan (z. B. Login, Entwurf, Freigabe). Einträge sind unveränderbar
            (append-only) und dienen der Nachvollziehbarkeit.
          </li>
        </ul>
        <h3>4. KI-Verarbeitung und Einwilligung</h3>
        <p>
          Entwürfe können über externe KI-Provider (z. B. DeepSeek, Kilo) erzeugt werden. Eingaben werden
          dabei pseudonymisiert (keine Klarnamen). Die Verarbeitung durch externe KI ist pro Mandant
          einwilligungspflichtig (Einstellungen → KI-Verarbeitung) und im System protokolliert. Ohne
          Einwilligung steht der Mock-Provider für Tests bereit.
        </p>
        <h3>5. Speicherung und Aufbewahrung</h3>
        <p>
          Speicherung in der Praxis-Datenbank (PostgreSQL). Patientenbezogene Inhalte können per
          Purge-Funktion (DSGVO-Löschkonzept) entfernt werden. Audit-Einträge bleiben aus Nachweisgründen
          erhalten.
        </p>
        <h3>6. Ihre Rechte</h3>
        <p>
          Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch sowie
          Beschwerde bei der Aufsichtsbehörde ({LEGAL.aufsichtsbehoerde}).
        </p>
      </div>
      <PlaceholderNote />
      <div className="row" style={{ marginTop: 16 }}>
        <Link className="link-btn" to="/impressum">
          ← Zum Impressum
        </Link>
      </div>
    </>
  )
}
