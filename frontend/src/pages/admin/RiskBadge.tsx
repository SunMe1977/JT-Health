import { Risk, riskText } from './shared'
export function RiskBadge({ risk }: { risk: Risk }) {
  return (
    <span
      className={`acc-risk ${risk === 'HIGH' ? 'acc-risk-high' : risk === 'MEDIUM' ? 'acc-risk-medium' : 'acc-risk-low'}`}
      title={riskText(risk)}
    >
      {risk === 'HIGH' ? '● Hoch' : risk === 'MEDIUM' ? '● Mittel' : '● Niedrig'}
    </span>
  )
}

/* ============================== GROUPS ============================== */
