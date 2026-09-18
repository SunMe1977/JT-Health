import { useEffect, useCallback } from 'react'

interface Shortcut {
  key: string
  ctrl?: boolean
  meta?: boolean
  shift?: boolean
  alt?: boolean
  description: string
  action: () => void
  preventDefault?: boolean
  global?: boolean
}

export function useKeyboardShortcuts(shortcuts: Shortcut[], deps: React.DependencyList = []) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      for (const shortcut of shortcuts) {
        const keyMatch = e.key.toLowerCase() === shortcut.key.toLowerCase()
        const ctrlMatch = !!shortcut.ctrl === (e.ctrlKey || e.metaKey)
        const shiftMatch = !!shortcut.shift === e.shiftKey
        const altMatch = !!shortcut.alt === e.altKey

        if (keyMatch && ctrlMatch && shiftMatch && altMatch) {
          if (shortcut.preventDefault !== false) e.preventDefault()
          shortcut.action()
          break
        }
      }
    },
    [shortcuts],
  )

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown, ...deps])
}

export function useGlobalShortcut(
  key: string,
  callback: () => void,
  options: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {},
) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === key.toLowerCase() &&
        !!options.ctrl === (e.ctrlKey || e.metaKey) &&
        !!options.shift === e.shiftKey &&
        !!options.alt === e.altKey
      ) {
        e.preventDefault()
        callback()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [key, callback, options.ctrl, options.shift, options.alt])
}

export const DEFAULT_SHORTCUTS = [
  { key: 'k', meta: true, description: 'Command Palette öffnen', action: () => {} },
  { key: '/', meta: true, description: 'Globale Suche fokussieren', action: () => {} },
  { key: 'd', meta: true, shift: true, description: 'Dashboard', action: () => {} },
  { key: 'p', meta: true, shift: true, description: 'Patienten', action: () => {} },
  { key: 't', meta: true, shift: true, description: 'Termine', action: () => {} },
  { key: 'a', meta: true, shift: true, description: 'AI Dokumentation', action: () => {} },
  { key: 's', meta: true, shift: true, description: 'Einstellungen', action: () => {} },
  { key: '?', shift: true, description: 'Tastenkürzel anzeigen', action: () => {} },
  { key: 'Escape', description: 'Dialog schließen / Suche abbrechen', action: () => {} },
] as const

export function formatShortcut(shortcut: {
  key: string
  ctrl?: boolean
  meta?: boolean
  shift?: boolean
  alt?: boolean
}) {
  const parts: string[] = []
  const isMac = typeof navigator !== 'undefined' && navigator.platform.includes('Mac')

  if (shortcut.ctrl || shortcut.meta) parts.push(isMac ? '⌘' : 'Ctrl')
  if (shortcut.shift) parts.push(isMac ? '⇧' : 'Shift')
  if (shortcut.alt) parts.push(isMac ? '⌥' : 'Alt')
  parts.push(shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key)

  return parts.join(isMac ? '' : '+')
}
