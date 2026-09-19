function BrandMark({ size = 52 }: { size?: number }) {
  return (
    <div className="loader-mark" style={{ width: size, height: size }} aria-hidden="true">
      <span className="loader-mark-ring" />
      <span className="loader-mark-core">JT</span>
    </div>
  )
}

function LoadingBar({ label }: { label: string }) {
  return (
    <div className="loader-bar-track" aria-hidden="true">
      <div className="loader-bar-fill" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

/** Vollbild-Splash beim App-Start (Session-Check). */
export function AppSplash({ message = 'Sitzung wird geladen …' }: { message?: string }) {
  return (
    <div className="loader-splash" role="status" aria-live="polite" aria-label={message}>
      <div className="loader-splash-card animate-rise">
        <BrandMark size={56} />
        <div className="loader-splash-text">
          <b>JT Health</b>
          <span>AI Practice Platform</span>
        </div>
        <p className="loader-message">
          <span className="loader-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          {message}
        </p>
        <LoadingBar label={message} />
      </div>
    </div>
  )
}

/** Skeleton-Vorschau beim Lazy-Routenwechsel — sieht wie die Zielseite aus. */
export function RouteLoader({ message = 'Bereich wird geladen …' }: { message?: string }) {
  return (
    <div className="route-loader" role="status" aria-live="polite" aria-busy="true" aria-label={message}>
      <div className="route-loader-head animate-rise">
        <BrandMark size={40} />
        <div className="route-loader-title">
          <div className="skeleton shimmer" style={{ width: '38%', height: 18 }} />
          <div className="skeleton shimmer" style={{ width: '24%', height: 12, marginTop: 8 }} />
        </div>
        <span className="route-loader-pill">
          <span className="route-loader-spinner" aria-hidden="true" />
          {message}
        </span>
      </div>

      <div className="route-loader-grid">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={`card route-loader-card animate-rise animate-rise-${i + 1}`}
            style={{ animationDelay: `${0.06 * i}s` }}
          >
            <div className="skeleton shimmer" style={{ width: '55%', height: 14 }} />
            <div className="skeleton shimmer" style={{ width: '85%', height: 12, marginTop: 10 }} />
            <div className="skeleton shimmer" style={{ width: '70%', height: 12, marginTop: 8 }} />
            <div className="route-loader-card-foot">
              <div className="skeleton shimmer" style={{ width: 84, height: 28, borderRadius: 999 }} />
              <div className="skeleton shimmer" style={{ width: 64, height: 28, borderRadius: 999 }} />
            </div>
          </div>
        ))}
      </div>
      <LoadingBar label={message} />
    </div>
  )
}
