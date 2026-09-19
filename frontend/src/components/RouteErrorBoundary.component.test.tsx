// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { RouteErrorBoundary } from './RouteErrorBoundary'

afterEach(cleanup)

function Boom(): never {
  throw new Error('kaputt')
}

describe('RouteErrorBoundary', () => {
  it('rendert Kinder ohne Fehler normal', () => {
    render(
      <RouteErrorBoundary fallback={<div>Fallback</div>}>
        <span>heile Welt</span>
      </RouteErrorBoundary>,
    )
    expect(screen.getByText('heile Welt')).not.toBeNull()
    expect(screen.queryByText('Fallback')).toBeNull()
  })

  it('zeigt Fallback und meldet Fehler mit Component-Stack', () => {
    const onError = vi.fn()
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(
        <RouteErrorBoundary fallback={<div role="alert">Seite kaputt</div>} onError={onError}>
          <Boom />
        </RouteErrorBoundary>,
      )
    } finally {
      consoleSpy.mockRestore()
    }
    expect(screen.getByRole('alert').textContent).toBe('Seite kaputt')
    expect(onError).toHaveBeenCalledOnce()
    const [error, info] = onError.mock.calls[0] as [Error, { componentStack?: string }]
    expect(error.message).toBe('kaputt')
    expect(typeof info.componentStack).toBe('string')
  })
})
