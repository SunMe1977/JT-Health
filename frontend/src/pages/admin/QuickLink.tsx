export function QuickLink({ title, hint, onGo }: { title: string; hint: string; onGo: () => void }) {
  return (
    <div className="card">
      <b>{title}</b>
      <p className="acc-muted">{hint}</p>
      <button className="secondary" onClick={onGo}>
        Öffnen →
      </button>
    </div>
  )
}

/* ============================== USERS ============================== */
