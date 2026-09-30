/**
 * Idempotenz-Schlüssel für die KI-Dokumentgenerierung: eine UUID pro logischem
 * Auftrag. Wiederholungen (Doppelklick, Verbindungsabbruch, Retry) senden
 * denselben Schlüssel — der Server liefert dann das gespeicherte Dokument
 * statt eines zweiten. Geänderter Inhalt bekommt einen neuen Schlüssel
 * (gleicher Schlüssel + anderer Inhalt meldet 409).
 */
export interface GenerationPayload {
  notes: string
  model?: string
  promptVersionId?: number
}

export function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  // Fallback (ältere Browser): 128 Bit aus Zufall + Zeit, Format wie UUID.
  const hex = (n: number) => {
    let out = ''
    for (let i = 0; i < n; i++) out += Math.floor(Math.random() * 16).toString(16)
    return out
  }
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${hex(4)}-${hex(12)}`
}

export function sameGenerationPayload(
  a: GenerationPayload | null | undefined,
  b: GenerationPayload | null | undefined,
): boolean {
  if (!a || !b) return false
  return (
    a.notes === b.notes &&
    (a.model ?? null) === (b.model ?? null) &&
    (a.promptVersionId ?? null) === (b.promptVersionId ?? null)
  )
}
