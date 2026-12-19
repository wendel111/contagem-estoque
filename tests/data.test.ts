import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { db } from '../src/db/db'
import * as repo from '../src/db/repo'
import { exportBackup, inspectBackup, restoreBackup } from '../src/db/backup'
import { parsePdfDocument } from '../src/pdf/parse'
import { buildPlan, classify, planCounts } from '../src/pdf/plan'
import { Decimal } from '../src/lib/num'
import { compareSessions } from '../src/lib/compare'
import { dueOf } from '../src/lib/schedule'

const ref = path.resolve(__dirname, '../reference')
const parse = async (f: string) => parsePdfDocument(await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ref, f))), useSystemFonts: true }).promise, OPS)

async function reset() {
  await db.delete(); await db.open()
}
async function setup() {
  const s = await repo.addSector('Freezer', 7)
  const mk = (name: string, patch: any) => repo.saveProduct({ ...repo.blankProduct(s.id, 0, name), ...patch })
  await mk('Muçarela', { method: 'weight_tare', unit: 'kg', decimals: 3, tareMode: 'manual' })
  await mk('Coca', { method: 'unit', unit: 'un', decimals: 0 })
  await mk('Frango', { method: 'unit_weight', unit: 'kg', decimals: 3, unitWeight: '0.35', inputUnit: 'g' })
  return s
}
const prod = async (n: string) => (await db.products.toArray()).find((p) => p.name === n)!

beforeEach(reset)

describe('sessão: rascunho, finalização, histórico', () => {
  it('rascunho sobrevive a "reabrir" o banco; finaliza com data; complete/parcial', async () => {
    const s = await setup()
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: 'Ana' })
    const muc = await prod('Muçarela')
    let e = { ...sess.entries[muc.id], raw: { gross: '5,800', tare: '0,650' } }
    await repo.saveEntry(sess.id, e)
    db.close(); await db.open() // simula fechar/abrir o app
    const again = await db.sessions.get(sess.id)
    expect(again!.status).toBe('draft')
    expect(again!.entries[muc.id].raw.gross).toBe('5,800')
    expect(again!.entries[muc.id].result).toBe('5.15')
    expect(again!.entries[muc.id].done).toBe(false)
    expect(await repo.findDraft([s.id])).toBeTruthy()
    // não salva entrada inválida
    expect(await repo.markDone(sess.id, { ...e, raw: { gross: '1', tare: '2' } })).toBeNull()
    const done = await repo.markDone(sess.id, again!.entries[muc.id])
    expect(done!.countedAt).toBeTruthy()
    const fin = await repo.finishSession(sess.id, { responsible: 'Ana' })
    expect(fin.status).toBe('finished')
    expect(fin.complete).toBe(false) // 1 de 3
    expect(Object.keys(fin.entries)).toEqual([muc.id])
    expect(fin.finishedAt).toBeTruthy()
    const last = await repo.buildLastMap()
    expect(last.get(muc.id)!.entry.result).toBe('5.15')
    expect(last.has((await prod('Coca')).id)).toBe(false)
  })

  it('não finaliza sem nenhum item contado', async () => {
    const s = await setup()
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    await expect(repo.finishSession(sess.id, { responsible: '' })).rejects.toThrow()
  })

  it('unidade × peso individual (g) via sessão', async () => {
    const s = await setup()
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    const fr = await prod('Frango')
    expect(sess.entries[fr.id].raw.unitWeight).toBe('350') // vem da config, não de contagens antigas
    const d = await repo.markDone(sess.id, { ...sess.entries[fr.id], raw: { qty: '12', unitWeight: '350' } })
    expect(d!.result).toBe('4.2')
  })

  it('correção cria revisão, preserva original e registra alterações', async () => {
    const s = await setup()
    const muc = await prod('Muçarela')
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: 'Ana' })
    await repo.markDone(sess.id, { ...sess.entries[muc.id], raw: { gross: '9', tare: '0,5' } })
    await repo.finishSession(sess.id, { responsible: 'Ana' })
    const rev = await repo.reviseSession(sess.id, 'Balança errada')
    expect(rev.status).toBe('draft')
    expect(rev.entries[muc.id].done).toBe(true)
    await repo.markDone(rev.id, { ...rev.entries[muc.id], raw: { gross: '8', tare: '0,5' } }, true)
    // enquanto revisão é rascunho, original continua válido
    expect((await repo.buildLastMap()).get(muc.id)!.entry.result).toBe('8.5')
    const fin = await repo.finishSession(rev.id, { responsible: 'Ana' })
    const orig = await db.sessions.get(sess.id)
    expect(orig!.entries[muc.id].result).toBe('8.5') // original intacto
    expect(orig!.supersededBy).toBe(rev.id)
    expect(fin.revisionNo).toBe(1)
    expect(fin.changes).toEqual([{ productId: muc.id, productName: 'Muçarela', before: '8.5', after: '7.5', unit: 'kg' }])
    expect((await repo.buildLastMap()).get(muc.id)!.entry.result).toBe('7.5')
    await expect(repo.reviseSession(sess.id, 'x')).rejects.toThrow()
  })

  it('comparação entre duas contagens reais', async () => {
    const s = await setup()
    const muc = await prod('Muçarela')
    const a = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    await repo.markDone(a.id, { ...a.entries[muc.id], raw: { gross: '9', tare: '0,5' } })
    const A = await repo.finishSession(a.id, { responsible: '' })
    const b = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    await repo.markDone(b.id, { ...b.entries[muc.id], raw: { gross: '7,7', tare: '0,5' } })
    const B = await repo.finishSession(b.id, { responsible: '' })
    const rows = compareSessions(A, B, 20)
    expect(rows[0].a).toBe('8.5'); expect(rows[0].b).toBe('7.2'); expect(rows[0].diff).toBe('-1.3')
  })

  it('periodicidade a partir de contagens reais', async () => {
    const s = await setup()
    const muc = await prod('Muçarela')
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    await repo.markDone(sess.id, { ...sess.entries[muc.id], raw: { gross: '1', tare: '0' } })
    await repo.finishSession(sess.id, { responsible: '' })
    const last = (await repo.buildLastMap()).get(muc.id)!
    expect(dueOf(7, last.at, Date.now()).state).toBe('ok')
    expect(dueOf(7, last.at, Date.now() + 8 * 86400000).state).toBe('late')
  })
})

describe('produtos', () => {
  it('exclusão definitiva é bloqueada se há histórico', async () => {
    const s = await setup()
    const muc = await prod('Muçarela')
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: '' })
    await repo.markDone(sess.id, { ...sess.entries[muc.id], raw: { gross: '1', tare: '0' } })
    await repo.finishSession(sess.id, { responsible: '' })
    expect(await repo.deleteProduct(muc.id)).toBe('has_history')
    expect(await repo.deleteProduct((await prod('Coca')).id)).toBe('deleted')
    expect(await repo.deleteSector(s.id)).toBe('has_products')
  })
  it('reordenar', async () => {
    await setup()
    const a = await prod('Coca')
    await repo.moveProduct(a.id, -1)
    expect((await prod('Coca')).order).toBeLessThan((await prod('Muçarela')).order)
  })
})

describe('importação de PDF: duplicados e preservação', () => {
  it('importa os 4 PDFs reais (166 produtos / 8 setores)', async () => {
    for (const f of fs.readdirSync(ref)) {
      const parsed = await parse(f)
      const ex = { sectors: await db.sectors.toArray(), products: await db.products.toArray() }
      const res = await repo.commitImport(buildPlan(parsed, ex))
      expect(res.productsAdded).toBeGreaterThan(0)
    }
    expect(await db.sectors.count()).toBe(8)
    expect(await db.products.count()).toBe(166)
    const names = (await db.sectors.toArray()).map((s) => s.name).sort()
    expect(names).toContain('Câmara Fria Bebidas')
    expect((await db.products.toArray()).every((p) => p.reviewed === false)).toBe(true)
    const eseco = (await db.sectors.toArray()).find((s) => s.name === 'Estoque Seco')!
    expect(eseco.freqDays).toBe(7)
    expect((await db.sectors.toArray()).find((s) => s.name === 'Frente De Loja' || s.name === 'Frente de Loja')!.freqDays).toBe(3)
  })

  it('reimportar o mesmo PDF não duplica nem altera nada', async () => {
    const f = 'Estoque_Seco_e_Freezer___Fabri.pdf'
    const parsed = await parse(f)
    await repo.commitImport(buildPlan(parsed, { sectors: [], products: [] }))
    const before = JSON.stringify((await db.products.toArray()).sort((a, b) => a.id.localeCompare(b.id)))
    // usuário personaliza um produto
    const n = (await db.products.toArray()).find((p) => p.name === 'NUTELLA')!
    await repo.saveProduct({ ...n, method: 'weight', unit: 'kg', decimals: 3, reviewed: true })
    const ex = { sectors: await db.sectors.toArray(), products: await db.products.toArray() }
    const plan = buildPlan(parsed, ex)
    expect(planCounts(plan).products).toBe(0)
    expect(plan.flatMap((s) => s.items).every((i) => i.status === 'duplicate' && !i.include)).toBe(true)
    const res = await repo.commitImport(plan)
    expect(res.productsAdded).toBe(0)
    const after = (await db.products.toArray()).find((p) => p.name === 'NUTELLA')!
    expect(after.method).toBe('weight') // não sobrescreveu
    expect(await db.products.count()).toBe(36)
    expect(before).toBeTruthy()
  })

  it('nomes parecidos e duplicados no próprio arquivo são sinalizados', async () => {
    const s = await repo.addSector('Mesa de Corte')
    await repo.saveProduct(repo.blankProduct(s.id, 0, 'BISCOFF CRUMBS'))
    const ex = { sectors: await db.sectors.toArray(), products: await db.products.toArray() }
    const plan = classify([{ key: 'a', name: 'mesa de corte', include: true, items: [
      { key: '1', name: 'BISCOFF BRUMBS', include: true, status: 'new' },
      { key: '2', name: 'Novo item', include: true, status: 'new' },
      { key: '3', name: 'novo  ITEM', include: true, status: 'new' },
      { key: '4', name: 'biscoff crumbs', include: true, status: 'new' },
    ] }], ex)
    expect(plan[0].existingId).toBe(s.id)
    expect(plan[0].items.map((i) => i.status)).toEqual(['similar', 'new', 'dup_in_file', 'duplicate'])
  })
})

describe('backup e restauração', () => {
  it('exporta, altera, restaura e confere igualdade total', async () => {
    const s = await setup()
    const muc = await prod('Muçarela')
    const sess = await repo.startSession({ sectorIds: [s.id], responsible: 'Ana' })
    await repo.markDone(sess.id, { ...sess.entries[muc.id], raw: { gross: '5,8', tare: '0,65' } })
    await repo.finishSession(sess.id, { responsible: 'Ana' })
    await repo.startSession({ sectorIds: [s.id], responsible: 'Rascunho' }) // rascunho também vai no backup
    await repo.saveSettings({ storeName: 'Pizzaria X' })
    const { json, counts } = await exportBackup()
    expect(counts).toEqual({ sectors: 1, products: 3, sessions: 2 })
    const snap = async () => JSON.stringify({ a: (await db.sectors.toArray()).sort((x, y) => x.id.localeCompare(y.id)), b: (await db.products.toArray()).sort((x, y) => x.id.localeCompare(y.id)), c: (await db.sessions.toArray()).sort((x, y) => x.id.localeCompare(y.id)), s: await repo.getSettings() })
    const original = await snap()
    // estraga tudo
    await db.sessions.clear(); await db.products.clear(); await repo.saveSettings({ storeName: 'outra' })
    await db.sectors.update(s.id, { name: 'lixo' })
    const { file, info } = await inspectBackup(json)
    expect(info).toMatchObject({ sectors: 1, products: 3, sessions: 2, drafts: 1 })
    await restoreBackup(file, 'replace')
    expect(await snap()).toBe(original)
    expect((await db.snapshots.toArray()).length).toBe(1) // ponto de restauração automático
  })
  it('rejeita arquivo inválido / adulterado; merge não sobrescreve', async () => {
    const s = await setup()
    const { json } = await exportBackup()
    await expect(inspectBackup('lixo')).rejects.toThrow(/inválido/)
    await expect(inspectBackup('{"app":"outro"}')).rejects.toThrow(/inválido/)
    const tampered = JSON.parse(json); tampered.data.products[0].name = 'HACK'
    await expect(inspectBackup(JSON.stringify(tampered))).rejects.toThrow(/corrompido/)
    await db.sectors.update(s.id, { name: 'Alterado depois' })
    const { file } = await inspectBackup(json)
    await restoreBackup(file, 'merge')
    expect((await db.sectors.get(s.id))!.name).toBe('Alterado depois')
    expect(await db.products.count()).toBe(3)
  })
})
