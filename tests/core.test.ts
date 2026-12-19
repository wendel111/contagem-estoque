import { describe, it, expect } from 'vitest'
import { calculate, newEntry, applyCalc } from '../src/lib/calc'
import { parseNum, fmt, fmtSigned } from '../src/lib/num'
import { dueOf } from '../src/lib/schedule'
import { compareSessions } from '../src/lib/compare'
import { similar, normName } from '../src/lib/ids'
import type { Session, Entry, Product } from '../src/lib/types'

const cfg = (method: any, extra: any = {}) => ({ method, decimals: 3, inputUnit: 'kg' as const, tareMode: 'manual' as const, unit: 'kg', ...extra })

describe('parseNum', () => {
  it('aceita vírgula, ponto e milhar', () => {
    expect(parseNum('5,800')!.toString()).toBe('5.8')
    expect(parseNum('5.8')!.toString()).toBe('5.8')
    expect(parseNum('1.234,5')!.toString()).toBe('1234.5')
    expect(parseNum('0,650')!.toString()).toBe('0.65')
  })
  it('rejeita negativos e lixo', () => {
    for (const s of ['-1', 'abc', '1e3', '1,2,3', '', ' ', '1.234.567', '--2']) expect(parseNum(s)).toBeNull()
  })
})

describe('formatação', () => {
  it('pt-BR', () => {
    expect(fmt('5.15', 3)).toBe('5,150')
    expect(fmt('1234.5', 1)).toBe('1.234,5')
    expect(fmtSigned('-1.3', 3)).toBe('-1,300')
    expect(fmtSigned('0', 3)).toBe('0,000')
  })
})

describe('métodos de contagem', () => {
  it('A. unidade', () => {
    const r = calculate(cfg('unit', { decimals: 0, unit: 'un' }), { qty: '24' })
    expect(r.ok && r.result).toBe('24')
    expect(calculate(cfg('unit', { decimals: 0 }), { qty: '2,5' }).ok).toBe(false)
    expect(calculate(cfg('unit', { decimals: 0 }), { qty: '-3' }).errors.qty).toMatch(/negativo/)
    expect(calculate(cfg('unit', { decimals: 0 }), { qty: '0' }).result).toBe('0')
    expect(calculate(cfg('unit', { decimals: 0 }), {}).empty).toBe(true)
  })
  it('B. peso decimal', () => {
    expect(calculate(cfg('weight'), { gross: '8,450' }).result).toBe('8.45')
  })
  it('B. peso em gramas -> kg', () => {
    expect(calculate(cfg('weight', { inputUnit: 'g' }), { gross: '350' }).result).toBe('0.35')
  })
  it('C. tara manual: 5,800 - 0,650 = 5,150', () => {
    const r = calculate(cfg('weight_tare'), { gross: '5,800', tare: '0,650' })
    expect(r.result).toBe('5.15')
    expect(r.tare).toBe('0.65')
    expect(r.gross).toBe('5.8')
  })
  it('C. vários recipientes: 3 × 0,300, bruto 8,500 => 7,600', () => {
    const r = calculate(cfg('weight_tare', { tareMode: 'container' }), { gross: '8,500', tare: '0,300', containers: '3' })
    expect(r.result).toBe('7.6')
    expect(r.tare).toBe('0.9')
  })
  it('C. tara fixa', () => {
    expect(calculate(cfg('weight_tare', { tareMode: 'fixed' }), { gross: '3', tare: '0,5' }).result).toBe('2.5')
  })
  it('C. tara > bruto é erro; tara obrigatória', () => {
    const r = calculate(cfg('weight_tare'), { gross: '0,5', tare: '1' })
    expect(r.ok).toBe(false)
    expect(r.errors.tare).toBeTruthy()
    expect(calculate(cfg('weight_tare'), { gross: '2' }).errors.tare).toBeTruthy()
  })
  it('C. peso líquido zero é válido (bruto == tara)', () => {
    expect(calculate(cfg('weight_tare'), { gross: '1', tare: '1' }).result).toBe('0')
  })
  it('D. 12 × 350 g = 4,200 kg', () => {
    const r = calculate(cfg('unit_weight', { inputUnit: 'g', decimals: 3 }), { qty: '12', unitWeight: '350' })
    expect(r.result).toBe('4.2')
  })
  it('D. unidades devem ser inteiras', () => {
    expect(calculate(cfg('unit_weight'), { qty: '2,5', unitWeight: '0,35' }).errors.qty).toBeTruthy()
  })
  it('E. combinada 5 × 1 kg + 350 g = 5,350 kg', () => {
    const r = calculate(cfg('combined', { inputUnit: 'g' }), { packs: '5', packSize: '1000', open: '350' })
    expect(r.result).toBe('5.35')
  })
  it('E. combinada só aberta / só fechadas', () => {
    expect(calculate(cfg('combined'), { packSize: '1', open: '0,35' }).result).toBe('0.35')
    expect(calculate(cfg('combined'), { packs: '2', packSize: '1' }).result).toBe('2')
    expect(calculate(cfg('combined'), { packSize: '1' }).ok).toBe(false)
  })
  it('sem erro de ponto flutuante (0,1+0,2)', () => {
    expect(calculate(cfg('combined'), { packs: '1', packSize: '0,1', open: '0,2' }).result).toBe('0.3')
    expect(calculate(cfg('unit_weight', { decimals: 3 }), { qty: '3', unitWeight: '0,1' }).result).toBe('0.3')
  })
  it('arredonda ROUND_HALF_UP nas casas configuradas', () => {
    expect(calculate(cfg('weight', { decimals: 2 }), { gross: '1,005' }).result).toBe('1.01')
  })
})

describe('entrada a partir do produto', () => {
  const p = { id: 'p', sectorId: 's', name: 'X', method: 'combined', unit: 'kg', decimals: 3, tareMode: 'manual', tare: null, unitWeight: null, packSize: '1', inputUnit: 'g', } as unknown as Product
  it('pré-preenche config, nunca contagens antigas', () => {
    const e = newEntry(p, 'S')
    expect(e.raw.packSize).toBe('1000')
    expect(e.done).toBe(false)
    e.raw.packs = '5'; e.raw.open = '350'
    expect(applyCalc(e).result).toBe('5.35')
  })
})

describe('periodicidade', () => {
  const T = (d: string) => new Date(d + 'T10:00:00').getTime()
  it('estados', () => {
    const now = T('2026-03-10')
    expect(dueOf(null, null, now).state).toBe('none')
    expect(dueOf(7, null, now).state).toBe('never')
    expect(dueOf(7, T('2026-03-10'), now).state).toBe('ok')
    expect(dueOf(7, T('2026-03-01'), now).state).toBe('late')
    expect(dueOf(7, T('2026-03-01'), now).daysLate).toBe(2)
    expect(dueOf(7, T('2026-03-03'), now).state).toBe('today')
    expect(dueOf(7, T('2026-03-04'), now).state).toBe('soon')
    expect(dueOf(7, T('2026-03-08'), now).state).toBe('ok')
    expect(dueOf(1, T('2026-03-10'), now).state).toBe('ok')
    expect(dueOf(1, T('2026-03-09'), now).state).toBe('today')
    expect(dueOf(1, T('2026-03-08'), now).state).toBe('late')
  })
  it('próxima data', () => {
    const d = dueOf(3, new Date('2026-03-30T22:00:00').getTime(), new Date('2026-03-31T09:00:00').getTime())
    expect(d.daysUntil).toBe(2)
  })
})

const ent = (id: string, name: string, res: string, unit = 'kg'): Entry => ({ productId: id, productName: name, sectorId: 's', sectorName: 'S', method: 'weight', unit, decimals: 3, inputUnit: 'kg', tareMode: 'manual', raw: {}, done: true, result: res })
const sess = (entries: Entry[]): Session => ({ id: Math.random() + '', status: 'finished', startedAt: 0, responsible: '', sectorIds: ['s'], sectorNames: ['S'], productIds: entries.map((e) => e.productId), entries: Object.fromEntries(entries.map((e) => [e.productId, e])), updatedAt: 0 })

describe('comparação', () => {
  it('Muçarela 8,500 -> 7,200 = -1,300', () => {
    const rows = compareSessions(sess([ent('1', 'Muçarela', '8.5')]), sess([ent('1', 'Muçarela', '7.2')]), 10)
    expect(rows[0].diff).toBe('-1.3')
    expect(rows[0].flag).toBe('alert')
  })
  it('limites, novos, removidos e unidade diferente', () => {
    const A = sess([ent('1', 'a', '10'), ent('2', 'b', '10'), ent('3', 'c', '1'), ent('4', 'd', '5')])
    const B = sess([ent('1', 'a', '10.5'), ent('2', 'b', '10'), ent('4', 'd', '5', 'un'), ent('5', 'e', '3')])
    const r = Object.fromEntries(compareSessions(A, B, 10).map((x) => [x.productId, x]))
    expect(r['1'].flag).toBe('none')
    expect(r['1'].diff).toBe('0.5')
    expect(r['2'].flag).toBe('none')
    expect(r['3'].flag).toBe('removed')
    expect(r['4'].flag).toBe('unit_mismatch')
    expect(r['5'].flag).toBe('new')
    expect(compareSessions(A, B, 4).find((x) => x.productId === '1')!.flag).toBe('alert')
    expect(compareSessions(A, B, 50, { '1': 1 }).find((x) => x.productId === '1')!.flag).toBe('alert')
  })
})

describe('duplicados', () => {
  it('nomes', () => {
    expect(normName('Açúcar  c/ Canela')).toBe('ACUCAR C CANELA')
    expect(similar('BISCOFF BRUMBS', 'BISCOFF CRUMBS')).toBe(true)
    expect(similar('MASSA 7', 'MASSA 8')).toBe(false)
    expect(similar('CX 12', 'CX 14')).toBe(false)
    expect(similar('LATA FANTA UVA', 'LATA FANTA LARANJA')).toBe(false)
    expect(similar('2LT SPRITE', '2LT SPRITE ZERO')).toBe(false)
  })
})

import { suggestName } from '../src/lib/names'
describe('validações de borda', () => {
  it('número gigante e zero recipientes', () => {
    expect(calculate(cfg('unit', { decimals: 0 }), { qty: '99999999' }).errors.qty).toMatch(/grande/)
    expect(calculate(cfg('weight_tare', { tareMode: 'container' }), { gross: '5', tare: '0,3', containers: '0' }).errors.containers).toMatch(/ao menos 1/)
    expect(calculate(cfg('weight_tare', { tareMode: 'container' }), { gross: '5', tare: '0,3', containers: '1' }).result).toBe('4.7')
  })
  it('vírgula e ponto equivalentes', () => {
    expect(calculate(cfg('weight'), { gross: '1,5' }).result).toBe(calculate(cfg('weight'), { gross: '1.5' }).result)
  })
})
describe('correção de nomes', () => {
  it('acentua só o que está errado', () => {
    expect(suggestName('AÇUCAR C/ CANELA')).toBe('AÇÚCAR C/ CANELA')
    expect(suggestName('AÇÚCAR C/ CANELA')).toBe('AÇÚCAR C/ CANELA')
    expect(suggestName('ACUCAR C/ CANELA')).toBe('AÇÚCAR C/ CANELA')
    expect(suggestName('MOLHO THAY SWEET CHILLI')).toBe('MOLHO THAI SWEET CHILLI')
    expect(suggestName('BISCOFF BRUMBS')).toBe('BISCOFF CRUMBS')
    expect(suggestName('AGUA COM GÁS')).toBe('ÁGUA COM GÁS')
    expect(suggestName('AGUA SEM GAS')).toBe('ÁGUA SEM GÁS')
    expect(suggestName('CX 7')).toBe('CX 7')
    expect(suggestName('MUÇARELA')).toBe('MUÇARELA')
  })
})
