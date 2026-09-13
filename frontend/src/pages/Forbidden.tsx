import { Link } from 'react-router-dom'

export default function Forbidden({ resource = 'diesen Bereich' }: { resource?: string }) {
  return (
    <div className="forbidden-wrap">
      <div className="forbidden-code" aria-hidden="true">
        403
      </div>
      <h2>Kein Zugriff</h2>
      <p className="muted">
        Deine Rolle darf {resource} nicht sehen. Wende dich an einen Admin, falls du Zugriff
        brauchst.
      </p>
      <Link className="link-btn" to="/">
        ← Zurück zum Dashboard
      </Link>
    </div>
  )
}
