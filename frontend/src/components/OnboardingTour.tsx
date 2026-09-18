import { useEffect, useRef, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ChevronLeft, ChevronRight, Check, FastForward } from 'lucide-react'

interface TourStep {
  element: string
  popover: {
    title: string
    description: string
    position?: 'top' | 'bottom' | 'left' | 'right'
    sideOffset?: number
    alignOffset?: number
  }
}

interface OnboardingTourProps {
  steps: TourStep[]
  autoStart?: boolean
  onComplete?: () => void
  onSkip?: () => void
  storageKey?: string
  showProgress?: boolean
}

export function OnboardingTour({
  steps,
  autoStart = false,
  onComplete,
  onSkip,
  storageKey = 'jt-health-onboarding-completed',
  showProgress = true,
}: OnboardingTourProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [currentStep, setCurrentStep] = useState(0)
  const tourStateRef = useRef({
    active: false,
    currentStep: 0,
  })

  const isCompleted = useCallback(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem(storageKey) === 'true'
  }, [storageKey])

  const markCompleted = useCallback(() => {
    localStorage.setItem(storageKey, 'true')
  }, [storageKey])

  useEffect(() => {
    if (autoStart && !isCompleted()) {
      const timer = setTimeout(() => startTour(), 1000)
      return () => clearTimeout(timer)
    }
  }, [autoStart, isCompleted])

  const startTour = useCallback(() => {
    tourStateRef.current = { active: true, currentStep: 0 }
    setCurrentStep(0)
    setIsOpen(true)
  }, [])

  const nextStep = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((prev) => prev + 1)
    } else {
      markCompleted()
      setIsOpen(false)
      onComplete?.()
    }
  }, [currentStep, steps.length, markCompleted, onComplete])

  const prevStep = useCallback(() => {
    setCurrentStep((prev) => Math.max(0, prev - 1))
  }, [])

  const skipTour = useCallback(() => {
    markCompleted()
    setIsOpen(false)
    onSkip?.()
  }, [markCompleted, onSkip])

  const closeTour = useCallback(() => {
    setIsOpen(false)
  }, [])

  if (!isOpen) return null

  const step = steps[currentStep]
  const targetElement = step ? document.querySelector(step.element) : null

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="onboarding-tour-overlay"
        onClick={closeTour}
      >
        {targetElement && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="onboarding-tour-popover"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              zIndex: 500,
              maxWidth: 360,
            }}
          >
            <div className="tour-header">
              <h3>{step.popover.title}</h3>
              <button className="tour-close" onClick={closeTour} aria-label="Tour schließen">
                <X size={18} />
              </button>
            </div>

            <div className="tour-content">
              <p>{step.popover.description}</p>
            </div>

            {showProgress && (
              <div
                className="tour-progress"
                role="progressbar"
                aria-valuenow={currentStep + 1}
                aria-valuemin={1}
                aria-valuemax={steps.length}
              >
                <div className="tour-progress-bar">
                  <motion.div
                    className="tour-progress-fill"
                    initial={{ width: 0 }}
                    animate={{ width: `${((currentStep + 1) / steps.length) * 100}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
                <span className="tour-progress-text">
                  Schritt {currentStep + 1} von {steps.length}
                </span>
              </div>
            )}

            <div className="tour-footer">
              {currentStep > 0 && (
                <button className="btn-secondary" onClick={prevStep} disabled={currentStep === 0}>
                  <ChevronLeft size={16} />
                  Zurück
                </button>
              )}

              <div className="tour-spacer" />

              {currentStep < steps.length - 1 ? (
                <button className="btn-primary" onClick={nextStep}>
                  Weiter
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  className="btn-primary"
                  onClick={() => {
                    markCompleted()
                    closeTour()
                    onComplete?.()
                  }}
                >
                  <Check size={16} />
                  Fertig
                </button>
              )}

              <button className="btn-ghost" onClick={skipTour}>
                <FastForward size={16} />
                Überspringen
              </button>
            </div>
          </motion.div>
        )}

        {targetElement && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="onboarding-tour-highlight"
            style={{
              position: 'fixed',
              zIndex: 450,
              pointerEvents: 'none',
              border: '3px solid var(--primary)',
              borderRadius: '8px',
              boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.75)',
              top: targetElement.getBoundingClientRect().top - 8,
              left: targetElement.getBoundingClientRect().left - 8,
              width: targetElement.getBoundingClientRect().width + 16,
              height: targetElement.getBoundingClientRect().height + 16,
            }}
          />
        )}
      </motion.div>
    </AnimatePresence>
  )
}

export function useOnboardingTour(_steps: TourStep[], storageKey = 'jt-health-onboarding-completed') {
  const [showTour, setShowTour] = useState(false)

  const startTour = useCallback(() => {
    setShowTour(true)
  }, [])

  const isCompleted = useCallback(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem(storageKey) === 'true'
  }, [storageKey])

  const resetTour = useCallback(() => {
    localStorage.removeItem(storageKey)
    setShowTour(true)
  }, [storageKey])

  return { showTour, setShowTour, startTour, isCompleted, resetTour }
}

export const DEFAULT_ONBOARDING_STEPS: TourStep[] = [
  {
    element: '[data-tour="sidebar"]',
    popover: {
      title: 'Navigation',
      description: 'Hier finden Sie alle Hauptbereiche: Dashboard, Patienten, Termine und AI-Dokumentation.',
      position: 'right',
    },
  },
  {
    element: '[data-tour="search"]',
    popover: {
      title: 'Globale Suche',
      description: 'Suchen Sie schnell nach Patienten. Drücken Sie ⌘K für die Command Palette.',
      position: 'bottom',
    },
  },
  {
    element: '[data-tour="theme-toggle"]',
    popover: {
      title: 'Design wechseln',
      description: 'Wählen Sie zwischen Light Mode, Dark Mode oder Systemeinstellung.',
      position: 'left',
    },
  },
  {
    element: '[data-tour="user-menu"]',
    popover: {
      title: 'Profil & Einstellungen',
      description: 'Verwalten Sie Ihr Profil, Einstellungen und melden Sie sich ab.',
      position: 'left',
    },
  },
]
