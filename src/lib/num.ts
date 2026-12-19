import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
export { Decimal }

/** Converte texto digitado (pt-BR ou ponto) em Decimal. Retorna null se inválido. */
export function parseNum(input: string | undefined | null): Decimal | null {
  if (input == null) return null
  let s = String(input).trim().replace(/\s/g, '')
  if (s === '') return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.') // 1.234,5 -> 1234.5
  else if ((s.match(/\./g) || []).length > 1) return null // 1.234.567 ambíguo
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null // sem sinal, sem notação científica
  try {
    return new Decimal(s)
  } catch {
    return null
  }
}

export function isBlank(s: string | undefined | null): boolean {
  return s == null || String(s).trim() === ''
}

/** Formata com vírgula e separador de milhar. */
export function fmt(value: string | Decimal | null | undefined, decimals = 3): string {
  if (value == null || value === '') return '—'
  const d = new Decimal(value)
  const fixed = d.toFixed(decimals, Decimal.ROUND_HALF_UP)
  const [int, frac] = fixed.split('.')
  const neg = int.startsWith('-')
  const digits = neg ? int.slice(1) : int
  const withSep = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return (neg ? '-' : '') + withSep + (frac ? ',' + frac : '')
}

/** Com sinal explícito (+/−) para diferenças. */
export function fmtSigned(value: string | Decimal, decimals = 3): string {
  const d = new Decimal(value)
  const s = fmt(d.abs(), decimals)
  if (d.isZero() || new Decimal(d.toFixed(decimals)).isZero()) return s
  return (d.isNegative() ? '-' : '+') + s
}

export const toKg = (d: Decimal, unit: 'kg' | 'g') => (unit === 'g' ? d.div(1000) : d)
export const fromKg = (d: Decimal, unit: 'kg' | 'g') => (unit === 'g' ? d.mul(1000) : d)
