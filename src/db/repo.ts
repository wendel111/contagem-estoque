import { db, DEFAULT_SETTINGS } from './db'
import { applyCalc, newEntry } from '../lib/calc'
import { normName, uid } from '../lib/ids'
import { Decimal } from '../lib/num'
import { suggestConfig, defaultFreq } from '../lib/suggest'
import type { Change, Entry, Product, Sector, Session, Settings } from '../lib/types'
import type { PlanSector } from '../pdf/plan'

/* ---------------- configurações ---------------- */
export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('app')
  return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) }
}
export async function saveSettings(patch: Partial<Settings>) {
  const cur = await getSettings()
  await db.settings.put({ key: 'app', value: { ...cur, ...patch } })
}

/* ---------------- setores ---------------- */
export async function addSector(name: string, freqDays: number | null = null): Promise<Sector> {
  const all = await db.sectors.toArray()
  const s: Sector = { id: uid(), name: name.trim(), order: Math.max(-1, ...all.map((x) => x.order)) + 1, freqDays, active: true, createdAt: Date.now(), updatedAt: Date.now() }
  await db.sectors.add(s)
  return s
}
export async function updateSector(id: string, patch: Partial<Sector>) {
  await db.sectors.update(id, { ...patch, updatedAt: Date.now() })
}
export async function moveSector(id: string, dir: -1 | 1) {
  const all = (await db.sectors.toArray()).sort((a, b) => a.order - b.order)
  const i = all.findIndex((s) => s.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= all.length) return
  await db.transaction('rw', db.sectors, async () => {
    all.splice(j, 0, all.splice(i, 1)[0])
    for (let k = 0; k < all.length; k++) await db.sectors.update(all[k].id, { order: k })
  })
}
export async function deleteSector(id: string): Promise<'ok' | 'has_products'> {
  const n = await db.products.where('sectorId').equals(id).count()
  if (n > 0) return 'has_products'
  await db.sectors.delete(id)
  return 'ok'
}

/* ---------------- produtos ---------------- */
export function blankProduct(sectorId: string, order: number, name = ''): Product {
  const now = Date.now()
  return {
    id: uid(), sectorId, name, order, method: 'unit', unit: 'un', decimals: 0, tareMode: 'manual',
    tare: null, unitWeight: null, packSize: null, inputUnit: 'kg', freqDays: null, alertPercent: null,
    notes: '', active: true, favorite: false, reviewed: true, createdAt: now, updatedAt: now,
  }
}
export async function saveProduct(p: Product) {
  const existing = await db.products.get(p.id)
  if (!existing) {
    const sib = await db.products.where('sectorId').equals(p.sectorId).toArray()
    p = { ...p, order: Math.max(-1, ...sib.map((x) => x.order)) + 1 }
  } else if (existing.sectorId !== p.sectorId) {
    const sib = await db.products.where('sectorId').equals(p.sectorId).toArray()
    p = { ...p, order: Math.max(-1, ...sib.map((x) => x.order)) + 1 }
  }
  await db.products.put({ ...p, name: p.name.trim(), updatedAt: Date.now() })
}
export async function patchProducts(ids: string[], patch: Partial<Product>) {
  await db.transaction('rw', db.products, async () => {
    for (const id of ids) await db.products.update(id, { ...patch, updatedAt: Date.now() })
  })
}
export async function moveProduct(id: string, dir: -1 | 1) {
  const p = await db.products.get(id)
  if (!p) return
  const sib = (await db.products.where('sectorId').equals(p.sectorId).toArray()).sort((a, b) => a.order - b.order)
  const i = sib.findIndex((x) => x.id === id)
  const j = i + dir
  if (j < 0 || j >= sib.length) return
  sib.splice(j, 0, sib.splice(i, 1)[0])
  await db.transaction('rw', db.products, async () => {
    for (let k = 0; k < sib.length; k++) await db.products.update(sib[k].id, { order: k })
  })
}
export async function productHasHistory(id: string): Promise<boolean> {
  const sessions = await db.sessions.toArray()
  return sessions.some((s) => !!s.entries[id])
}
/** Exclusão definitiva só para produto sem nenhum histórico; caso contrário, apenas inativar. */
export async function deleteProduct(id: string): Promise<'deleted' | 'has_history'> {
  if (await productHasHistory(id)) return 'has_history'
  await db.products.delete(id)
  return 'deleted'
}

/* ---------------- última contagem / periodicidade ---------------- */
export interface LastCount { at: number; entry: Entry; sessionId: string }
export async function buildLastMap(): Promise<Map<string, LastCount>> {
  const sessions = await db.sessions.where('status').equals('finished').toArray()
  const map = new Map<string, LastCount>()
  for (const s of sessions) {
    if (s.supersededBy) continue // a revisão vale no lugar do original
    for (const e of Object.values(s.entries)) {
      if (!e.done || e.countedAt == null) continue
      const cur = map.get(e.productId)
      if (!cur || e.countedAt > cur.at) map.set(e.productId, { at: e.countedAt, entry: e, sessionId: s.id })
    }
  }
  return map
}

/* ---------------- sessões de contagem ---------------- */
export interface StartOpts { sectorIds: string[]; responsible: string; onlyIds?: string[]; referenceId?: string }

export async function startSession(o: StartOpts): Promise<Session> {
  const sectors = (await db.sectors.toArray()).filter((s) => o.sectorIds.includes(s.id)).sort((a, b) => a.order - b.order)
  const products = (await db.products.toArray())
    .filter((p) => p.active && o.sectorIds.includes(p.sectorId) && (!o.onlyIds || o.onlyIds.includes(p.id)))
    .sort((a, b) => sectors.findIndex((s) => s.id === a.sectorId) - sectors.findIndex((s) => s.id === b.sectorId) || a.order - b.order)
  const nameOf = new Map(sectors.map((s) => [s.id, s.name]))
  const now = Date.now()
  const sess: Session = {
    id: uid(), status: 'draft', startedAt: now, responsible: o.responsible,
    sectorIds: sectors.map((s) => s.id), sectorNames: sectors.map((s) => s.name),
    productIds: products.map((p) => p.id),
    entries: Object.fromEntries(products.map((p) => [p.id, newEntry(p, nameOf.get(p.sectorId)!)])),
    referenceId: o.referenceId, updatedAt: now,
  }
  await db.sessions.add(sess)
  await saveSettings({ responsible: o.responsible })
  return sess
}

export async function findDraft(sectorIds: string[]): Promise<Session | undefined> {
  const key = [...sectorIds].sort().join('|')
  return (await db.sessions.where('status').equals('draft').toArray()).find((s) => !s.revisionOf && [...s.sectorIds].sort().join('|') === key)
}

/** Grava o rascunho da entrada (a cada digitação). Recalcula; `done` só se resultado válido. */
export async function saveEntry(sessionId: string, entry: Entry) {
  const e = applyCalc(entry)
  await db.sessions.update(sessionId, { [`entries.${e.productId}`]: e, updatedAt: Date.now() } as any)
  return e
}

/** Marca a entrada como contada (botão Salvar). Retorna false se inválida. */
export async function markDone(sessionId: string, entry: Entry, keepCountedAt = false): Promise<Entry | null> {
  const e = applyCalc({ ...entry, done: true })
  if (e.result == null) return null
  const out = { ...e, done: true, countedAt: keepCountedAt && entry.countedAt ? entry.countedAt : Date.now() }
  await db.sessions.update(sessionId, { [`entries.${out.productId}`]: out, updatedAt: Date.now() } as any)
  return out
}

export async function reopenEntry(sessionId: string, entry: Entry) {
  const out = { ...entry, done: false, countedAt: undefined }
  await db.sessions.update(sessionId, { [`entries.${out.productId}`]: out, updatedAt: Date.now() } as any)
}

export async function discardDraft(id: string) {
  const s = await db.sessions.get(id)
  if (s && s.status === 'draft') await db.sessions.delete(id)
}

export async function finishSession(id: string, o: { responsible: string; notes?: string; revisionReason?: string }): Promise<Session> {
  return db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(id)
    if (!s || s.status !== 'draft') throw new Error('Sessão não está em rascunho')
    const done = Object.fromEntries(Object.entries(s.entries).filter(([, e]) => e.done && e.result != null))
    if (!Object.keys(done).length) throw new Error('Nenhum produto contado')
    const now = Date.now()
    const upd: Session = {
      ...s, entries: done, status: 'finished', responsible: o.responsible, notes: o.notes,
      complete: s.productIds.every((pid) => !!done[pid]), updatedAt: now,
    }
    if (s.revisionOf) {
      const orig = await db.sessions.get(s.revisionOf)
      if (!orig) throw new Error('Original não encontrado')
      upd.revisedAt = now
      upd.finishedAt = orig.finishedAt
      upd.revisionReason = o.revisionReason ?? s.revisionReason
      upd.changes = diffSessions(orig, upd)
      await db.sessions.update(orig.id, { supersededBy: id, updatedAt: now })
    } else upd.finishedAt = now
    await db.sessions.put(upd)
    return upd
  })
}

export function diffSessions(before: Session, after: Session): Change[] {
  const ids = new Set([...Object.keys(before.entries), ...Object.keys(after.entries)])
  const out: Change[] = []
  for (const id of ids) {
    const a = before.entries[id]?.done ? before.entries[id] : undefined
    const b = after.entries[id]?.done ? after.entries[id] : undefined
    const same = a && b && new Decimal(a.result!).eq(b.result!) && a.unit === b.unit
    if (same || (!a && !b)) continue
    const base = (b ?? a)!
    out.push({ productId: id, productName: base.productName, before: a?.result ?? null, after: b?.result ?? null, unit: base.unit })
  }
  return out
}

/** Correção = nova revisão; o original permanece intacto até a revisão ser finalizada. */
export async function reviseSession(origId: string, reason: string): Promise<Session> {
  const orig = await db.sessions.get(origId)
  if (!orig || orig.status !== 'finished') throw new Error('Só é possível corrigir contagens finalizadas')
  if (orig.supersededBy) throw new Error('Esta contagem já foi substituída por uma revisão')
  const open = (await db.sessions.where('revisionOf').equals(origId).toArray()).find((s) => s.status === 'draft')
  if (open) return open
  const products = new Map((await db.products.toArray()).map((p) => [p.id, p]))
  const sectors = new Map((await db.sectors.toArray()).map((s) => [s.id, s]))
  const entries: Record<string, Entry> = {}
  for (const pid of orig.productIds) {
    if (orig.entries[pid]) entries[pid] = JSON.parse(JSON.stringify(orig.entries[pid]))
    else if (products.has(pid)) entries[pid] = newEntry(products.get(pid)!, sectors.get(products.get(pid)!.sectorId)?.name ?? '')
  }
  const now = Date.now()
  const rev: Session = {
    ...orig, id: uid(), status: 'draft', entries, revisionOf: orig.id, revisionNo: (orig.revisionNo ?? 0) + 1,
    revisionReason: reason, supersededBy: undefined, changes: undefined, revisedAt: undefined, updatedAt: now,
  }
  await db.sessions.add(rev)
  return rev
}

/* ---------------- importação ---------------- */
export interface CommitResult { sectorsAdded: number; productsAdded: number; skipped: number }

/** Só ADICIONA. Nunca altera ou remove setores/produtos existentes. */
export async function commitImport(plan: PlanSector[]): Promise<CommitResult> {
  return db.transaction('rw', db.sectors, db.products, async () => {
    let sectorsAdded = 0, productsAdded = 0, skipped = 0
    const secs = await db.sectors.toArray()
    let nextSector = Math.max(-1, ...secs.map((s) => s.order)) + 1
    const byName = new Map(secs.map((s) => [normName(s.name), s.id]))
    for (const ps of plan) {
      const items = ps.items.filter((i) => i.name.trim())
      if (!ps.include) { skipped += items.length; continue }
      const picked = items.filter((i) => i.include)
      skipped += items.length - picked.length
      if (!picked.length) continue
      let sectorId = ps.existingId ?? byName.get(normName(ps.name))
      let sectorName = ps.name
      if (!sectorId) {
        const s: Sector = { id: uid(), name: ps.name.trim(), order: nextSector++, freqDays: defaultFreq(ps.name), active: true, createdAt: Date.now(), updatedAt: Date.now() }
        await db.sectors.add(s)
        sectorId = s.id
        byName.set(normName(ps.name), s.id)
        sectorsAdded++
      } else sectorName = secs.find((s) => s.id === sectorId)?.name ?? ps.name
      const sib = await db.products.where('sectorId').equals(sectorId).toArray()
      let order = Math.max(-1, ...sib.map((x) => x.order)) + 1
      for (const it of picked) {
        const sug = suggestConfig(sectorName, it.name)
        const p = { ...blankProduct(sectorId, order++, it.name.trim()), ...sug, reviewed: false }
        await db.products.add(p)
        productsAdded++
      }
    }
    return { sectorsAdded, productsAdded, skipped }
  })
}
