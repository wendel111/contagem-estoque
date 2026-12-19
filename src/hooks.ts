import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, DEFAULT_SETTINGS } from './db/db'
import { buildLastMap, findDraft, getSettings, startSession } from './db/repo'
import { dueOf, effectiveFreq, needsCount, type Due } from './lib/schedule'
import type { Product, Sector, Session, Settings } from './lib/types'

export function useSettings(): Settings {
  return useLiveQuery(getSettings, [], DEFAULT_SETTINGS) as Settings
}
export const useSectors = () => (useLiveQuery(() => db.sectors.orderBy('order').toArray(), []) ?? []) as Sector[]
export const useProducts = () => (useLiveQuery(() => db.products.toArray(), []) ?? []) as Product[]
export const useSessions = () => (useLiveQuery(() => db.sessions.toArray(), []) ?? []) as Session[]
export const useLastMap = () => useLiveQuery(buildLastMap, [], undefined)

export interface SectorStatus {
  sector: Sector
  products: Product[]
  late: number
  pending: number // nunca contado ou vence hoje
  soon: number
  ok: number
  none: number
  nextDay: number | null
  nextTs: number | null
  lastAt: number | null
  needs: Product[]
}

/** Estados de periodicidade de todos os produtos e agregados por setor. */
export function useSchedule() {
  const sectors = useSectors()
  const products = useProducts()
  const last = useLastMap()
  const settings = useSettings()
  return useMemo(() => {
    const now = Date.now()
    const dues = new Map<string, Due>()
    const bySector: SectorStatus[] = []
    for (const sector of sectors.filter((s) => s.active)) {
      const list = products.filter((p) => p.active && p.sectorId === sector.id).sort((a, b) => a.order - b.order)
      const st: SectorStatus = { sector, products: list, late: 0, pending: 0, soon: 0, ok: 0, none: 0, nextDay: null, nextTs: null, lastAt: null, needs: [] }
      for (const p of list) {
        const lastAt = last?.get(p.id)?.at ?? null
        const d = dueOf(effectiveFreq(p, sector), lastAt, now, settings.soonDays)
        dues.set(p.id, d)
        if (d.state === 'late') st.late++
        else if (d.state === 'never' || d.state === 'today') st.pending++
        else if (d.state === 'soon') st.soon++
        else if (d.state === 'ok') st.ok++
        else st.none++
        if (needsCount(d.state)) st.needs.push(p)
        if (lastAt && (st.lastAt == null || lastAt > st.lastAt)) st.lastAt = lastAt
        if (d.dueDay != null && (st.nextDay == null || d.dueDay < st.nextDay)) {
          st.nextDay = d.dueDay
          st.nextTs = lastAt! + (d.freqDays ?? 0) * 86400000
        }
      }
      bySector.push(st)
    }
    return { sectors, products, last, dues, bySector, ready: last !== undefined, now }
  }, [sectors, products, last, settings.soonDays])
}

/** Inicia (ou retoma) uma contagem e navega para ela. */
export function useStartCount() {
  const nav = useNavigate()
  return async (sectorIds: string[], opts: { onlyIds?: string[]; responsible?: string; referenceId?: string } = {}) => {
    const existing = !opts.onlyIds && !opts.referenceId ? await findDraft(sectorIds) : undefined
    const s = existing ?? (await startSession({ sectorIds, responsible: opts.responsible ?? (await getSettings()).responsible, onlyIds: opts.onlyIds, referenceId: opts.referenceId }))
    nav(`/contagem/${s.id}`)
  }
}
