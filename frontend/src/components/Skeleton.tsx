import { motion } from 'framer-motion'

interface SkeletonProps {
  variant?: 'text' | 'circular' | 'rectangular' | 'card' | 'table-row' | 'patient-card' | 'appointment'
  width?: string | number
  height?: string | number
  lines?: number
  animation?: 'pulse' | 'wave' | 'shimmer'
  className?: string
}

export function Skeleton({
  variant = 'text',
  width = '100%',
  height = '1rem',
  lines = 1,
  className = '',
}: SkeletonProps) {
  const baseStyles: React.CSSProperties = {
    borderRadius: variant === 'circular' ? '50%' : variant === 'text' ? '4px' : '8px',
    background:
      'linear-gradient(100deg, var(--border) 20%, color-mix(in srgb, var(--border-strong) 55%, transparent) 40%, var(--card) 50%, color-mix(in srgb, var(--border-strong) 55%, transparent) 60%, var(--border) 80%)',
    backgroundSize: '200% 100%',
  }

  if (variant === 'card') {
    return (
      <div className={`skeleton-card ${className}`} style={{ width, minHeight: height }}>
        <motion.div
          style={{ ...baseStyles, width: '60%', height: '24px', marginBottom: '16px' }}
          animate={{ backgroundPosition: ['-200%', '200%'] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
        />
        {Array.from({ length: lines || 3 }).map((_, i) => (
          <motion.div
            key={i}
            style={{
              ...baseStyles,
              width: `${90 - i * 10}%`,
              height: '16px',
              marginBottom: '12px',
              borderRadius: '4px',
            }}
            animate={{ backgroundPosition: ['-200%', '200%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: i * 0.1 }}
          />
        ))}
        <motion.div
          style={{ ...baseStyles, width: '40%', height: '36px', borderRadius: '999px', marginTop: '16px' }}
          animate={{ backgroundPosition: ['-200%', '200%'] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
        />
      </div>
    )
  }

  if (variant === 'patient-card') {
    return (
      <div className={`skeleton-patient-card ${className}`} style={{ width }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          <motion.div
            style={{ ...baseStyles, width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0 }}
            animate={{ backgroundPosition: ['-200%', '200%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <motion.div
              style={{
                ...baseStyles,
                width: '70%',
                height: '20px',
                marginBottom: '8px',
                borderRadius: '4px',
              }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
            />
            <motion.div
              style={{
                ...baseStyles,
                width: '40%',
                height: '14px',
                marginBottom: '4px',
                borderRadius: '4px',
              }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.1 }}
            />
            <motion.div
              style={{ ...baseStyles, width: '50%', height: '14px', borderRadius: '4px' }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.2 }}
            />
          </div>
          <motion.div
            style={{ ...baseStyles, width: '80px', height: '28px', borderRadius: '999px', flexShrink: 0 }}
            animate={{ backgroundPosition: ['-200%', '200%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
        </div>
      </div>
    )
  }

  if (variant === 'appointment') {
    return (
      <div className={`skeleton-appointment ${className}`} style={{ width }}>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          <motion.div
            style={{ ...baseStyles, width: '12px', height: '12px', borderRadius: '50%', flexShrink: 0 }}
            animate={{ backgroundPosition: ['-200%', '200%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
          <div style={{ flex: 1 }}>
            <motion.div
              style={{
                ...baseStyles,
                width: '80%',
                height: '18px',
                marginBottom: '6px',
                borderRadius: '4px',
              }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
            />
            <motion.div
              style={{ ...baseStyles, width: '60%', height: '14px', borderRadius: '4px' }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: 0.1 }}
            />
          </div>
          <motion.div
            style={{ ...baseStyles, width: '100px', height: '28px', borderRadius: '999px', flexShrink: 0 }}
            animate={{ backgroundPosition: ['-200%', '200%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
        </div>
      </div>
    )
  }

  if (variant === 'table-row') {
    return (
      <div className={`skeleton-table-row ${className}`} style={{ width }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, 1fr)',
            gap: '16px',
            alignItems: 'center',
          }}
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <motion.div
              key={i}
              style={{
                ...baseStyles,
                width: '100%',
                height: i === 0 ? '32px' : '16px',
                borderRadius: i === 0 ? '50%' : '4px',
                aspectRatio: i === 0 ? '1' : 'auto',
              }}
              animate={{ backgroundPosition: ['-200%', '200%'] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: i * 0.05 }}
            />
          ))}
        </div>
      </div>
    )
  }

  const items = Array.from({ length: lines }).map((_, i) => (
    <motion.div
      key={i}
      style={{
        ...baseStyles,
        width: lines > 1 && i === lines - 1 ? '60%' : width,
        height,
        marginBottom: lines > 1 ? '8px' : 0,
      }}
      animate={{ backgroundPosition: ['-200%', '200%'] }}
      transition={{ duration: 1.4, repeat: Infinity, ease: 'linear', delay: i * 0.1 }}
    />
  ))

  return (
    <div className={`skeleton ${className}`} style={{ width }}>
      {items}
    </div>
  )
}

export function SkeletonGrid({
  columns = 3,
  rows = 2,
  gap = '24px',
  cardHeight = '200px',
}: {
  columns?: number
  rows?: number
  gap?: string
  cardHeight?: string
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap }}>
      {Array.from({ length: columns * rows }).map((_, i) => (
        <Skeleton key={i} variant="card" height={cardHeight} />
      ))}
    </div>
  )
}

export function SkeletonList({
  items = 5,
  variant = 'patient-card' as 'patient-card' | 'appointment',
}: {
  items?: number
  variant?: 'patient-card' | 'appointment'
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {Array.from({ length: items }).map((_, i) => (
        <Skeleton key={i} variant={variant} />
      ))}
    </div>
  )
}
