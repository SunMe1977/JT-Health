import { useState } from 'react'
import { useLocation } from 'react-router-dom'

// Reine CSS-Transitionen (ohne Framer-Motion): Einstieg per Keyframes,
// kein Exit um Suspense (würde den Fallback hängen lassen).
// prefers-reduced-motion wird global per CSS abgefangen
// (alle Animationen kollabieren auf 0.01 ms).

export function PageTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation()

  return (
    <div key={location.pathname} className="page-transition">
      {children}
    </div>
  )
}

export function StaggerContainer({ children }: { children: React.ReactNode; delay?: number }) {
  return <div>{children}</div>
}

export function StaggerItem({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <div className="stagger-item" style={{ ['--stagger-delay' as string]: `${delay}s` }}>
      {children}
    </div>
  )
}

export function FadeIn({
  children,
  delay = 0,
}: {
  children: React.ReactNode
  delay?: number
  direction?: 'up' | 'down' | 'left' | 'right'
}) {
  return (
    <div className="stagger-item" style={{ ['--stagger-delay' as string]: `${delay}s` }}>
      {children}
    </div>
  )
}

export function SlideIn({
  children,
  delay = 0,
}: {
  children: React.ReactNode
  delay?: number
  from?: 'left' | 'right' | 'top' | 'bottom'
}) {
  return (
    <div className="stagger-item" style={{ ['--stagger-delay' as string]: `${delay}s` }}>
      {children}
    </div>
  )
}

export function ScaleIn({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <div className="animate-pop" style={{ animationDelay: `${delay}s`, animationDuration: '0.3s' }}>
      {children}
    </div>
  )
}

export function HoverScale({ children, scale = 1.02 }: { children: React.ReactNode; scale?: number }) {
  return (
    <div className="hover-scale" style={{ ['--hover-scale' as string]: String(scale) }}>
      {children}
    </div>
  )
}

export function Ripple({ children }: { children: React.ReactNode }) {
  const [ripples, setRipples] = useState<Array<{ x: number; y: number; id: number }>>([])

  const addRipple = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const id = Date.now()
    setRipples((prev) => [...prev, { x: e.clientX - rect.left, y: e.clientY - rect.top, id }])
    setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== id)), 600)
  }

  return (
    <button onClick={addRipple} style={{ position: 'relative', overflow: 'hidden' }}>
      {children}
      {ripples.map((ripple) => (
        <span key={ripple.id} className="ripple-ink" style={{ left: ripple.x, top: ripple.y }} />
      ))}
    </button>
  )
}
