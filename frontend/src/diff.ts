export interface DiffRow {
  type: 'same' | 'add' | 'del'
  text: string
}

/**
 * Zeilenweiser Diff zweier Texte (LCS). Genutzt für Prompt-Vergleiche.
 * Deterministisch: Bei Mehrdeutigkeit werden Löschungen zuerst ausgegeben.
 */
export function diffLines(oldText: string, newText: string): DiffRow[] {
  if (oldText === '' && newText === '') return []
  if (oldText === '') return [{ type: 'add', text: newText }]
  if (newText === '') return [{ type: 'del', text: oldText }]

  const a = oldText.split('\n')
  const b = newText.split('\n')
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const rows: DiffRow[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'del', text: a[i] })
      i++
    } else {
      rows.push({ type: 'add', text: b[j] })
      j++
    }
  }
  while (i < m) {
    rows.push({ type: 'del', text: a[i] })
    i++
  }
  while (j < n) {
    rows.push({ type: 'add', text: b[j] })
    j++
  }
  return rows
}
