/**
 * Minimales Frontend-Observability-Modul (ohne Vendor-Lock-in).
 *
 * - `reportError` sammelt unbehandelte UI-Fehler (Error Boundary, API-Fails).
 * - Ohne `VITE_ERROR_REPORT_URL` bleibt alles lokal (console + CustomEvent
 *   `jt-health:error`, an das Monitoring bei Bedarf andocken kann).
 * - Mit URL: Beacon-POST `{message, stack, context, url, at}` — PII-frei halten
 *   (keine Patientennamen/Notizen mitsenden; nur technische Kontexte).
 */

export interface ErrorContext {
  [key: string]: string | number | boolean | null | undefined
}

function endpoint(): string | null {
  const url = import.meta.env?.VITE_ERROR_REPORT_URL as string | undefined
  return url && url.trim() !== '' ? url : null
}

export function reportError(error: unknown, context: ErrorContext = {}): void {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined

  // Immer lokal sichtbar — auch ohne Backend-Anbindung.
  console.error('[jt-health:error]', message, { ...context, stack })

  try {
    window.dispatchEvent(new CustomEvent('jt-health:error', { detail: { message, context } }))
  } catch {
    /* ignore */
  }

  const url = endpoint()
  if (!url) return
  try {
    const payload = JSON.stringify({
      message: message.slice(0, 500),
      stack: stack?.slice(0, 2000),
      context,
      url: window.location.href,
      at: new Date().toISOString(),
    })
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }))
    } else {
      void fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      })
    }
  } catch {
    /* Reporting darf nie die App brechen */
  }
}
