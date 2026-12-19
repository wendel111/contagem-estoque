export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)

export const normName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}

/** Parecido o bastante para alertar duplicata (ex.: BISCOFF BRUMBS ~ BISCOFF CRUMBS). */
export function similar(a: string, b: string): boolean {
  const x = normName(a), y = normName(b)
  if (x === y) return true
  if (Math.min(x.length, y.length) < 5) return false
  if ((x.match(/\d+/g) || []).join('|') !== (y.match(/\d+/g) || []).join('|')) return false // números diferentes = produtos diferentes
  return levenshtein(x, y) <= Math.max(1, Math.floor(Math.min(x.length, y.length) / 10))
}
