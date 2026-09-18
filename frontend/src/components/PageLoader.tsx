import { motion, useReducedMotion } from 'framer-motion'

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
      <motion.div
        className="loader-bar-fill"
        initial={{ x: '-110%' }}
        animate={{ x: '240%' }}
        transition={{ duration: 1.4, repeat: Infinity, ease: [0.4, 0, 0.2, 1] }}
      />
      <span className="sr-only">{label}</span>
    </div>
  )
}

/** Vollbild-Splash beim App-Start (Session-Check). */
export function AppSplash({ message = 'Sitzung wird geladen …' }: { message?: string }) {
  const reduceMotion = useReducedMotion()
  return (
    <div className="loader-splash" role="status" aria-live="polite" aria-label={message}>
      <motion.div
        className="loader-splash-card"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98, filter: 'blur(6px)' }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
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
      </motion.div>
    </div>
  )
}

/** Skeleton-Vorschau beim Lazy-Routenwechsel — sieht wie die Zielseite aus. */
export function RouteLoader({ message = 'Bereich wird geladen …' }: { message?: string }) {
  const reduceMotion = useReducedMotion()
  const shimmer = reduceMotion ? {} : { backgroundPosition: ['200% 0', '-200% 0'] as unknown as string }

  return (
    <div className="route-loader" role="status" aria-live="polite" aria-busy="true" aria-label={message}>
      <motion.div
        className="route-loader-head"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        <BrandMark size={40} />
        <div className="route-loader-title">
          <motion.div
            className="skeleton shimmer"
            style={{ width: '38%', height: 18 }}
            animate={shimmer}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
          <motion.div
            className="skeleton shimmer"
            style={{ width: '24%', height: 12, marginTop: 8 }}
            animate={shimmer}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.15 }}
          />
        </div>
        <span className="route-loader-pill">
          <span className="route-loader-spinner" aria-hidden="true" />
          {message}
        </span>
      </motion.div>

      <div className="route-loader-grid">
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="card route-loader-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.06 * i, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="skeleton shimmer"
              style={{ width: '55%', height: 14 }}
              animate={shimmer}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: i * 0.1 }}
            />
            <motion.div
              className="skeleton shimmer"
              style={{ width: '85%', height: 12, marginTop: 10 }}
              animate={shimmer}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.1 + i * 0.1 }}
            />
            <motion.div
              className="skeleton shimmer"
              style={{ width: '70%', height: 12, marginTop: 8 }}
              animate={shimmer}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.2 + i * 0.1 }}
            />
            <div className="route-loader-card-foot">
              <motion.div
                className="skeleton shimmer"
                style={{ width: 84, height: 28, borderRadius: 999 }}
                animate={shimmer}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
              />
              <motion.div
                className="skeleton shimmer"
                style={{ width: 64, height: 28, borderRadius: 999 }}
                animate={shimmer}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.12 }}
              />
            </div>
          </motion.div>
        ))}
      </div>
      <LoadingBar label={message} />
    </div>
  )
}
