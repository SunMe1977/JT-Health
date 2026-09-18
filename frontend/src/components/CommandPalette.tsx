import { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Home,
  Users,
  Calendar,
  FileText,
  Settings,
  Shield,
  BarChart2,
  HelpCircle,
  Keyboard,
  ChevronRight,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { defineAbilitiesFor } from '../abilities'
import { useTheme } from '../hooks/useTheme'

interface CommandItem {
  id: string
  label: string
  description?: string
  icon?: React.ReactNode
  keywords?: string[]
  action: () => void
  shortcut?: string
  section?: string
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [items, setItems] = useState<CommandItem[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { user } = useAuth()
  const { setTheme } = useTheme()
  // defineAbilitiesFor erzeugt pro Aufruf eine neue Instanz. Ohne Memo
  // aendert sich `ability` bei jedem Render, das Effect unten liefe nach
  // jedem setItems erneut -> infinite render loop (leeres Dashboard).
  const ability = useMemo(() => (user ? defineAbilitiesFor(user) : null), [user])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setIsOpen(true)
      }
      if (e.key === 'Escape') {
        setIsOpen(false)
        setQuery('')
        setSelectedIndex(0)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      setTimeout(() => inputRef.current?.focus(), 50)
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  useEffect(() => {
    if (!user || !ability) return

    const canManageAdmin = ability.can('manage', 'Admin')
    const canReadActivity = ability.can('read', 'Activity')

    const allItems: CommandItem[] = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        description: 'Übersicht & Statistiken',
        icon: <Home size={16} />,
        keywords: ['start', 'home', 'übersicht'],
        action: () => navigate('/'),
        shortcut: 'G D',
        section: 'Navigation',
      },
      {
        id: 'patients',
        label: 'Patienten',
        description: 'Patientenverwaltung',
        icon: <Users size={16} />,
        keywords: ['patient', 'liste', 'verwaltung'],
        action: () => navigate('/patients'),
        shortcut: 'G P',
        section: 'Navigation',
      },
      {
        id: 'appointments',
        label: 'Termine',
        description: 'Terminkalender',
        icon: <Calendar size={16} />,
        keywords: ['termin', 'kalender', 'planung'],
        action: () => navigate('/appointments'),
        shortcut: 'G T',
        section: 'Navigation',
      },
      {
        id: 'documents',
        label: 'AI Dokumentation',
        description: 'Dokumente erstellen & verwalten',
        icon: <FileText size={16} />,
        keywords: ['dokument', 'ai', 'brief', 'bericht'],
        action: () => navigate('/documents'),
        shortcut: 'G A',
        section: 'Navigation',
      },
      {
        id: 'settings',
        label: 'Einstellungen',
        description: 'Benutzereinstellungen',
        icon: <Settings size={16} />,
        keywords: ['einstellung', 'konfiguration', 'profil'],
        action: () => navigate('/settings'),
        shortcut: 'G S',
        section: 'Navigation',
      },
      {
        id: 'theme-light',
        label: 'Light Mode',
        description: 'Helles Design aktivieren',
        icon: <Sun size={16} />,
        keywords: ['hell', 'light', 'design', 'theme'],
        action: () => setTheme('light'),
        section: 'Design',
      },
      {
        id: 'theme-dark',
        label: 'Dark Mode',
        description: 'Dunkles Design aktivieren',
        icon: <Moon size={16} />,
        keywords: ['dunkel', 'dark', 'design', 'theme'],
        action: () => setTheme('dark'),
        section: 'Design',
      },
      {
        id: 'theme-system',
        label: 'System Theme',
        description: 'Systemeinstellung folgen',
        icon: <Monitor size={16} />,
        keywords: ['system', 'auto', 'design', 'theme'],
        action: () => setTheme('system'),
        section: 'Design',
      },
    ]

    if (canManageAdmin) {
      allItems.push(
        {
          id: 'admin-users',
          label: 'Benutzer verwalten',
          description: 'Admin: Benutzerverwaltung',
          icon: <Shield size={16} />,
          keywords: ['admin', 'benutzer', 'user', 'verwaltung'],
          action: () => navigate('/admin/users'),
          section: 'Admin',
        },
        {
          id: 'admin-prompts',
          label: 'Prompt-Versionen',
          description: 'Admin: Prompt-Management',
          icon: <FileText size={16} />,
          keywords: ['admin', 'prompt', 'version', 'ai'],
          action: () => navigate('/admin/prompts'),
          section: 'Admin',
        },
        {
          id: 'admin-providers',
          label: 'AI-Provider',
          description: 'Admin: AI-Provider konfigurieren',
          icon: <BarChart2 size={16} />,
          keywords: ['admin', 'provider', 'ai', 'modell'],
          action: () => navigate('/admin/providers'),
          section: 'Admin',
        },
        {
          id: 'admin-consent',
          label: 'Datenschutz',
          description: 'Admin: Datenschutzeinstellungen',
          icon: <Shield size={16} />,
          keywords: ['admin', 'datenschutz', 'privacy', 'consent'],
          action: () => navigate('/admin/consent'),
          section: 'Admin',
        },
        {
          id: 'admin-evaluations',
          label: 'Regression & Tests',
          description: 'Admin: Evaluation & Tests',
          icon: <BarChart2 size={16} />,
          keywords: ['admin', 'evaluation', 'test', 'regression'],
          action: () => navigate('/admin/evaluations'),
          section: 'Admin',
        },
      )
    }

    if (canReadActivity && !canManageAdmin) {
      allItems.push({
        id: 'activity',
        label: 'Meine Aktivitäten',
        description: 'Persönliches Aktivitätsprotokoll',
        icon: <BarChart2 size={16} />,
        keywords: ['aktivität', 'protokoll', 'log', 'history'],
        action: () => navigate('/activity'),
        shortcut: 'G A',
        section: 'Navigation',
      })
    }

    allItems.push(
      {
        id: 'shortcuts',
        label: 'Tastenkürzel anzeigen',
        description: 'Alle Shortcuts anzeigen',
        icon: <Keyboard size={16} />,
        keywords: ['shortcut', 'tastatur', 'kürzel', 'hilfe'],
        action: () => navigate('/shortcuts'),
        shortcut: '?',
        section: 'Hilfe',
      },
      {
        id: 'help',
        label: 'Hilfe & Dokumentation',
        description: 'Online-Hilfe öffnen',
        icon: <HelpCircle size={16} />,
        keywords: ['hilfe', 'help', 'dokumentation', 'manual'],
        action: () => window.open('https://docs.jt-health.de', '_blank'),
        shortcut: 'F1',
        section: 'Hilfe',
      },
    )

    setItems(allItems)
  }, [user, ability, navigate, setTheme])

  const filteredItems = items
    .filter((item) => {
      if (!query) return true
      const search = query.toLowerCase()
      return (
        item.label.toLowerCase().includes(search) ||
        item.description?.toLowerCase().includes(search) ||
        item.keywords?.some((k) => k.toLowerCase().includes(search)) ||
        item.shortcut?.toLowerCase().includes(search)
      )
    })
    .sort((a, b) => {
      const aMatch = a.label.toLowerCase().startsWith(query.toLowerCase())
      const bMatch = b.label.toLowerCase().startsWith(query.toLowerCase())
      if (aMatch && !bMatch) return -1
      if (!aMatch && bMatch) return 1
      return 0
    })

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => Math.min(prev + 1, filteredItems.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => Math.max(prev - 1, 0))
    } else if (e.key === 'Enter' && filteredItems[selectedIndex]) {
      e.preventDefault()
      filteredItems[selectedIndex].action()
      setIsOpen(false)
      setQuery('')
      setSelectedIndex(0)
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      setQuery('')
      setSelectedIndex(0)
    }
  }

  const selectedItem = filteredItems[selectedIndex]

  useEffect(() => {
    if (selectedItem && listRef.current) {
      const element = listRef.current.querySelector(`[data-id="${selectedItem.id}"]`)
      element?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedIndex, selectedItem])

  if (!isOpen) return null

  // Fokus-Trap: Tab rotiert innerhalb des Dialogs, Fokus entkommt nicht
  // in die Seite dahinter (wichtig für Screenreader-/Tastatur-Nutzung).
  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !dialogRef.current) return
    const focusables = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'input, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null)
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="command-palette-overlay"
        onClick={() => {
          setIsOpen(false)
          setQuery('')
          setSelectedIndex(0)
        }}
      >
        <motion.div
          ref={dialogRef}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="command-palette"
          role="dialog"
          aria-modal="true"
          aria-label="Befehlsmenü"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={trapTab}
        >
          <div className="command-palette-header">
            <Search className="command-palette-search-icon" size={18} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelectedIndex(0)
              }}
              onKeyDown={handleKeyDown}
              placeholder="Befehl oder Suche eingeben…"
              className="command-palette-input"
              autoFocus
              spellCheck={false}
            />
            <kbd className="command-palette-hint">⌘K</kbd>
          </div>

          <div className="command-palette-content">
            {filteredItems.length === 0 ? (
              <div className="command-palette-empty">
                <Search size={24} />
                <p>Keine Befehle gefunden</p>
                <span>Versuche einen anderen Suchbegriff</span>
              </div>
            ) : (
              <div ref={listRef} className="command-palette-list" role="listbox">
                {Object.entries(
                  filteredItems.reduce(
                    (sections, item) => {
                      const section = item.section || 'Sonstiges'
                      if (!sections[section]) sections[section] = []
                      sections[section].push(item)
                      return sections
                    },
                    {} as Record<string, CommandItem[]>,
                  ),
                ).map(([sectionName, items]) => (
                  <div key={sectionName}>
                    <div className="command-palette-section">{sectionName}</div>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        className={`command-palette-item ${selectedItem?.id === item.id ? 'selected' : ''}`}
                        onClick={() => {
                          item.action()
                          setIsOpen(false)
                          setQuery('')
                          setSelectedIndex(0)
                        }}
                        data-id={item.id}
                      >
                        <span className="command-palette-item-icon">{item.icon}</span>
                        <div className="command-palette-item-content">
                          <div className="command-palette-item-label">{item.label}</div>
                          {item.description && (
                            <div className="command-palette-item-description">{item.description}</div>
                          )}
                        </div>
                        {item.shortcut && (
                          <kbd className="command-palette-item-shortcut">{item.shortcut}</kbd>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="command-palette-footer">
            <ChevronRight size={14} />
            <span>Enter</span> ausführen ·
            <ChevronRight size={14} />
            <span>Esc</span> schließen
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
