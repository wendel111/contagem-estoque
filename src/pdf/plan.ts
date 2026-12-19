import { normName, similar, uid } from '../lib/ids'
import { prettySector } from '../lib/suggest'
import type { Product, Sector } from '../lib/types'
import type { ParsedPdf } from './parse'

export type ItemStatus = 'new' | 'duplicate' | 'similar' | 'dup_in_file'
export interface PlanItem {
  key: string
  name: string
  include: boolean
  status: ItemStatus
  match?: string // nome existente com o qual colide
}
export interface PlanSector {
  key: string
  name: string
  existingId?: string // setor já cadastrado (mesclado, nunca recriado)
  include: boolean
  items: PlanItem[]
}
export interface Existing {
  sectors: Sector[]
  products: Product[]
}

/** Recalcula setor existente e estado de duplicidade de cada item. */
export function classify(plan: PlanSector[], ex: Existing): PlanSector[] {
  return plan.map((ps) => {
    const sec = ex.sectors.find((s) => normName(s.name) === normName(ps.name))
    const existing = sec ? ex.products.filter((p) => p.sectorId === sec.id) : []
    const seen: string[] = []
    const items = ps.items.map((it) => {
      const n = normName(it.name)
      let status: ItemStatus = 'new'
      let match: string | undefined
      const exact = existing.find((p) => normName(p.name) === n)
      if (!n) status = 'new'
      else if (exact) (status = 'duplicate'), (match = exact.name)
      else if (seen.includes(n)) status = 'dup_in_file'
      else {
        const sim = existing.find((p) => similar(p.name, it.name))
        if (sim) (status = 'similar'), (match = sim.name)
        else {
          const simFile = ps.items.find((o) => o.key !== it.key && seen.includes(normName(o.name)) && similar(o.name, it.name))
          if (simFile) (status = 'similar'), (match = simFile.name)
        }
      }
      if (n) seen.push(n)
      return { ...it, status, match }
    })
    return { ...ps, existingId: sec?.id, items }
  })
}

export function buildPlan(parsed: ParsedPdf, ex: Existing): PlanSector[] {
  const raw: PlanSector[] = parsed.sectors.map((s) => ({
    key: uid(),
    name: prettySector(s.name),
    include: true,
    items: s.products.map((name) => ({ key: uid(), name, include: true, status: 'new' as ItemStatus })),
  }))
  return classify(raw, ex).map((ps) => ({ ...ps, items: ps.items.map((i) => ({ ...i, include: i.status === 'new' })) }))
}

export const planCounts = (plan: PlanSector[]) => {
  const act = plan.filter((s) => s.include)
  const items = act.flatMap((s) => s.items.filter((i) => i.include && i.name.trim()))
  return {
    sectors: act.length,
    newSectors: act.filter((s) => !s.existingId && s.items.some((i) => i.include && i.name.trim())).length,
    products: items.length,
    skipped: act.flatMap((s) => s.items).filter((i) => !i.include).length,
  }
}
