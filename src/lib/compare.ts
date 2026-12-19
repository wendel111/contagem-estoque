import { Decimal } from './num'
import type { Session } from './types'

export type Flag = 'none' | 'alert' | 'new' | 'removed' | 'unit_mismatch'

export interface CompareRow {
  productId: string
  name: string
  sectorName: string
  unit: string
  decimals: number
  a?: string // anterior
  b?: string // atual
  diff?: string // b - a
  pct?: number | null // |diff| / a * 100
  flag: Flag
}

/**
 * Compara duas contagens finalizadas (A = anterior, B = atual).
 * Mostra apenas a diferença numérica: não classifica causa (perda, consumo, etc.).
 */
export function compareSessions(
  A: Session,
  B: Session,
  alertPercent: number,
  perProductPercent: Record<string, number | null | undefined> = {},
): CompareRow[] {
  const ids = new Set<string>()
  for (const s of [A, B]) for (const e of Object.values(s.entries)) if (e.done) ids.add(e.productId)
  const rows: CompareRow[] = []
  for (const id of ids) {
    const ea = A.entries[id]?.done ? A.entries[id] : undefined
    const eb = B.entries[id]?.done ? B.entries[id] : undefined
    const base = eb ?? ea!
    const row: CompareRow = {
      productId: id,
      name: base.productName,
      sectorName: base.sectorName,
      unit: base.unit,
      decimals: Math.max(ea?.decimals ?? 0, eb?.decimals ?? 0),
      a: ea?.result,
      b: eb?.result,
      flag: 'none',
    }
    if (ea && eb) {
      if (ea.unit !== eb.unit) row.flag = 'unit_mismatch'
      else {
        const d = new Decimal(eb.result!).minus(ea.result!)
        row.diff = d.toFixed()
        const prev = new Decimal(ea.result!)
        row.pct = prev.isZero() ? (d.isZero() ? 0 : null) : d.abs().div(prev.abs()).mul(100).toNumber()
        const limit = perProductPercent[id] ?? alertPercent
        if (!d.isZero() && (row.pct == null || row.pct >= limit)) row.flag = 'alert'
      }
    } else if (eb) row.flag = 'new'
    else row.flag = 'removed'
    rows.push(row)
  }
  const sectorOrder = [...new Set([...B.sectorNames, ...A.sectorNames])]
  rows.sort((x, y) => sectorOrder.indexOf(x.sectorName) - sectorOrder.indexOf(y.sectorName) || x.name.localeCompare(y.name))
  return rows
}
