import { roleLabel } from '../../api'
import { Icon } from '../../ui'
import type {
  AdminUser,
  AiConsent,
  PermissionCatalogEntry,
  PermissionsOverview,
  PromptEntry,
  ProviderEntry,
  RoleEntry,
} from '../../types'

import { TabId } from './shared'
import { QuickLink } from './QuickLink'
export function OverviewTab(props: {
  overview: PermissionsOverview | null
  users: AdminUser[]
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  auditTotal: number | null
  providers: ProviderEntry[]
  prompts: PromptEntry[]
  consent: AiConsent | null
  onGo: (t: TabId) => void
}) {
  const { overview, users, roles, catalog, auditTotal, providers, prompts, consent, onGo } = props
  const admins = users.filter((u) => u.role === 'ADMIN' && u.enabled)
  const disabled = users.filter((u) => !u.enabled)
  const withOverrides = users.filter((u) => u.customOverrideCount > 0)
  const dangerousCount = catalog.filter((c) => c.dangerous).length
  const activeProvider = providers.find((p) => p.current)

  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="users" size={14} /> Benutzer
          </h3>
          <div className="acc-kpi-value">{overview?.users ?? users.length}</div>
          <div className="acc-kpi-sub">
            {admins.length} Admins · {disabled.length} deaktiviert
          </div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Rollen
          </h3>
          <div className="acc-kpi-value">{overview?.roles ?? roles.length}</div>
          <div className="acc-kpi-sub">{roles.map((r) => r.role).join(' · ')}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Berechtigungen
          </h3>
          <div className="acc-kpi-value">{catalog.length}</div>
          <div className="acc-kpi-sub">{dangerousCount} hochsensibel</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="edit" size={14} /> Overrides
          </h3>
          <div className="acc-kpi-value">{overview?.customOverrides ?? 0}</div>
          <div className="acc-kpi-sub">{withOverrides.length} Benutzer weichen von der Rolle ab</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Audit-Ereignisse
          </h3>
          <div className="acc-kpi-value">{auditTotal ?? '–'}</div>
          <div className="acc-kpi-sub">Organisationsbereich</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> KI-Ebene
          </h3>
          <div className="acc-kpi-value">{prompts.length}</div>
          <div className="acc-kpi-sub">
            Provider: {activeProvider?.name ?? '–'} · Consent:{' '}
            {consent ? (consent.externalAiConsent ? 'extern ✓' : 'nur lokal') : '–'}
          </div>
        </div>
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>So funktioniert der Zugriff</h3>
          <ol className="acc-muted" style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Rollen-Standard</b> — jeder Benutzer hat genau eine Rolle (ADMIN, THERAPIST, MITARBEITER) mit
              einem festen Berechtigungssatz.
            </li>
            <li>
              <b>Individueller Override</b> — ein Admin kann einzelne Berechtigungen pro Benutzer gewähren
              oder entziehen. Overrides gewinnen immer gegenüber der Rolle.
            </li>
            <li>
              <b>Effektiver Zugang</b> — was der Benutzer tatsächlich darf = Rolle ± Overrides. Das Backend
              prüft dies bei jeder Anfrage erneut.
            </li>
          </ol>
          <div className="acc-chips">
            <span className="acc-chip">ADMIN: alles außer eigenem Aktivitätsfeed</span>
            <span className="acc-chip">THERAPIST: klinische Arbeit</span>
            <span className="acc-chip">MITARBEITER: Lesen + Termine</span>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Rollenverteilung</h3>
          {roles.map((r) => {
            const count = users.filter((u) => u.role === r.role).length
            const pct = users.length ? Math.round((count / users.length) * 100) : 0
            return (
              <div key={r.role} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span style={{ width: 110 }}>
                  <b>{roleLabel(r.role)}</b> <span className="acc-muted">({count})</span>
                </span>
                <span className="acc-bar" style={{ flex: 1 }}>
                  <span style={{ width: `${pct}%` }} />
                </span>
                <span className="acc-muted">{r.permissionCount} Rechte</span>
              </div>
            )
          })}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="secondary" onClick={() => onGo('matrix')}>
              Zuordnungsmatrix öffnen
            </button>
            <button className="secondary" onClick={() => onGo('security')}>
              Sicherheitslage
            </button>
          </div>
        </div>
      </div>

      <div className="acc-grid-3" style={{ marginTop: 12 }}>
        <QuickLink
          title="Benutzerzugang prüfen"
          hint="Benutzer suchen, effektiven Zugang und die Begründung jeder Gewährung sehen."
          onGo={() => onGo('effective')}
        />
        <QuickLink
          title="Rolle verstehen"
          hint="Zugewiesene Berechtigungen, Mitglieder, betroffene Module."
          onGo={() => onGo('roles')}
        />
        <QuickLink
          title="Berechtigung verstehen"
          hint="Kategorie, Risiko, welche Rollen und Benutzer sie erhalten."
          onGo={() => onGo('permissions')}
        />
      </div>
    </>
  )
}
