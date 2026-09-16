import { describe, expect, it } from 'vitest'
import { diffLines } from './diff'

describe('diffLines', () => {
  it('meldet identische Texte als unverändert', () => {
    const rows = diffLines('a\nb', 'a\nb')
    expect(rows).toEqual([
      { type: 'same', text: 'a' },
      { type: 'same', text: 'b' },
    ])
  })

  it('erkennt Hinzufügungen und Löschungen', () => {
    const rows = diffLines('a\nb\nc', 'a\nx\nc\nd')
    expect(rows.filter((r) => r.type === 'del').map((r) => r.text)).toEqual(['b'])
    expect(rows.filter((r) => r.type === 'add').map((r) => r.text)).toEqual(['x', 'd'])
    expect(rows.filter((r) => r.type === 'same').map((r) => r.text)).toEqual(['a', 'c'])
  })

  it('leerer Alt-Text ergibt nur Hinzufügungen', () => {
    expect(diffLines('', 'neu')).toEqual([{ type: 'add', text: 'neu' }])
  })
})
