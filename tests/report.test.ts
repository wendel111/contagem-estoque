import 'fake-indexeddb/auto'
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { buildSessionPdf, buildConsolidatedPdf } from '../src/pdf/report'
import { newEntry, applyCalc } from '../src/lib/calc'
import { blankProduct } from '../src/db/repo'
import type { Session } from '../src/lib/types'

const text = async (blob: Blob) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')), 'r.pdf')
  fs.writeFileSync(f, Buffer.from(await blob.arrayBuffer()))
  return { f, txt: execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }), info: execFileSync('pdfinfo', [f], { encoding: 'utf8' }) }
}

function mkSession(n = 3): Session {
  const entries: Session['entries'] = {}
  const ids: string[] = []
  const mk = (name: string, patch: any, raw: any) => {
    const p = { ...blankProduct('sec', 0, name), ...patch }
    const e = applyCalc({ ...newEntry(p, 'Freezer'), raw: { ...newEntry(p, 'Freezer').raw, ...raw }, done: true })
    e.countedAt = 1; entries[p.id] = e; ids.push(p.id)
  }
  mk('MUÇARELA', { method: 'weight_tare', unit: 'kg', decimals: 3 }, { gross: '5,800', tare: '0,650' })
  mk('LATA COCA-COLA', { method: 'unit', unit: 'un', decimals: 0 }, { qty: '24' })
  mk('FRANGO', { method: 'unit_weight', unit: 'kg', decimals: 3, inputUnit: 'g', unitWeight: '0.35' }, { qty: '12', unitWeight: '350' })
  for (let i = 0; i < n; i++) mk('PRODUTO ' + i, { method: 'combined', unit: 'kg', decimals: 3, inputUnit: 'g', packSize: '1' }, { packs: '5', packSize: '1000', open: '350' })
  return { id: 's1', status: 'finished', startedAt: new Date('2026-03-10T09:30:00').getTime(), finishedAt: new Date('2026-03-10T09:45:00').getTime(), responsible: 'Ana Júlia', sectorIds: ['sec'], sectorNames: ['Freezer'], productIds: [...ids, 'x'], entries, notes: 'Balança recalibrada.', updatedAt: 1 }
}

describe('PDF da contagem', () => {
  it('conteúdo obrigatório, valores calculados e A4', async () => {
    const { txt, info } = await text(buildSessionPdf(mkSession(), { storeName: 'Pizzaria Fabri' }))
    expect(info).toMatch(/A4/)
    for (const t of ['Pizzaria Fabri', '10/03/2026', '09:45', 'Ana Júlia', 'FREEZER', 'MUÇARELA', '5,800 kg', '0,650 kg', '5,150', '24', '4,200', '5,350', 'Balança recalibrada', 'Assinatura', 'Página 1 de 1', 'contagem parcial'])
      expect(txt, t).toContain(t)
  })
  it('pagina com muitos produtos e repete cabeçalho/rodapé', async () => {
    const { txt, info } = await text(buildSessionPdf(mkSession(80), { storeName: 'Loja' }))
    const pages = +/Pages:\s+(\d+)/.exec(info)![1]
    expect(pages).toBeGreaterThan(1)
    expect(txt).toContain(`Página ${pages} de ${pages}`)
    expect((txt.match(/Relatório de contagem de estoque/g) ?? []).length).toBe(pages)
  })
})

describe('PDF consolidado: totais entre setores', () => {
  it('soma o mesmo produto/unidade de setores diferentes e mantém cada setor separado', async () => {
    const mk = (id: string, name: string, order: number) => ({ id, name, order, freqDays: 7, active: true, createdAt: 0, updatedAt: 0 })
    const p1 = { ...blankProduct('a', 0, 'CX 7'), id: 'p1' }, p2 = { ...blankProduct('b', 0, 'CX 7'), id: 'p2' }, p3 = { ...blankProduct('b', 1, 'OUTRO'), id: 'p3' }
    const ent = (p: any, sec: string, q: string) => { const e = applyCalc({ ...newEntry(p, sec), raw: { qty: q }, done: true }); e.countedAt = 1; return { at: new Date('2026-03-10T10:00:00').getTime(), entry: e, sessionId: 's' } }
    const last = new Map([['p1', ent(p1, 'Estoque Seco', '35')], ['p2', ent(p2, 'Frente de Loja', '12')], ['p3', ent(p3, 'Frente de Loja', '4')]])
    const { txt } = await text(buildConsolidatedPdf({ sectors: [mk('a', 'Estoque Seco', 0), mk('b', 'Frente de Loja', 1)], products: [p1, p2, p3], last, settings: { storeName: 'L', responsible: '' } }))
    expect(txt).toContain('TOTAIS POR PRODUTO')
    expect(txt).toMatch(/CX 7\s+Estoque Seco \+ Frente de Loja\s+47\s+un/)
    expect(txt).not.toMatch(/OUTRO\s+Frente de Loja/)
  })
})

describe('PDF consolidado', () => {
  it('todos os setores com data de cada contagem e "Não contado"', async () => {
    const sess = mkSession(0)
    const prods = Object.values(sess.entries).map((e, i) => ({ ...blankProduct('sec', i, e.productName), id: e.productId }))
    prods.push({ ...blankProduct('sec2', 0, 'NUNCA CONTADO') })
    const last = new Map(Object.values(sess.entries).map((e) => [e.productId, { at: new Date('2026-03-10T09:45:00').getTime(), entry: e, sessionId: 's1' }]))
    const mkSec = (id: string, name: string, order: number) => ({ id, name, order, freqDays: 7, active: true, createdAt: 0, updatedAt: 0 })
    const { txt } = await text(buildConsolidatedPdf({ sectors: [mkSec('sec', 'Freezer', 0), mkSec('sec2', 'Estoque Seco', 1)], products: prods, last, settings: { storeName: 'Loja X', responsible: 'Ana' } }))
    for (const t of ['Produtos com contagem', 'Relatório consolidado', 'FREEZER', 'ESTOQUE SECO', '10/03/2026 09:45', 'Não contado', '5,150', 'NUNCA CONTADO']) expect(txt, t).toContain(t)
  })
})
