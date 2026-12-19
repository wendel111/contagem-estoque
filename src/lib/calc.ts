import { Decimal, fmt, fromKg, isBlank, parseNum, toKg } from './num'
import type { Entry, Method, Product, TareMode, WeightUnit } from './types'

export interface CalcConfig {
  method: Method
  decimals: number
  inputUnit: WeightUnit
  tareMode: TareMode
  unit: string
}

export interface CalcResult {
  ok: boolean
  result?: string
  gross?: string
  tare?: string
  detail?: string
  errors: Record<string, string> // por campo
  message?: string // erro geral
  empty?: boolean // nada digitado ainda
}

/** Campos digitados por método. */
export const FIELDS: Record<Method, string[]> = {
  unit: ['qty'],
  weight: ['gross'],
  weight_tare: ['gross', 'tare', 'containers'],
  unit_weight: ['qty', 'unitWeight'],
  combined: ['packs', 'packSize', 'open'],
}

const PRIMARY: Record<Method, string[]> = {
  unit: ['qty'],
  weight: ['gross'],
  weight_tare: ['gross'],
  unit_weight: ['qty'],
  combined: ['packs', 'open'],
}

function field(raw: Record<string, string>, k: string, errors: Record<string, string>, required: boolean, label: string): Decimal | null {
  const v = raw[k]
  if (isBlank(v)) {
    if (required) errors[k] = `Informe ${label}`
    return null
  }
  const n = parseNum(v)
  if (!n) {
    errors[k] = /^-/.test(String(v).trim()) ? 'Não pode ser negativo' : 'Valor inválido'
    return null
  }
  if (n.gt(1_000_000)) {
    errors[k] = 'Valor muito grande'
    return null
  }
  return n
}

const r = (d: Decimal, dec: number) => d.toDecimalPlaces(dec, Decimal.ROUND_HALF_UP)

export function calculate(cfg: CalcConfig, raw: Record<string, string>): CalcResult {
  const errors: Record<string, string> = {}
  const u = cfg.inputUnit
  const dec = cfg.decimals
  const w = (d: Decimal) => toKg(d, u)
  const showW = (d: Decimal) => fmt(d, 3) + ' kg'
  const empty = PRIMARY[cfg.method].every((k) => isBlank(raw[k]))
  const fail = (message?: string): CalcResult => ({ ok: false, errors, message, empty })
  const checkInt = (k: string, d: Decimal | null) => {
    if (d && dec === 0 && !d.isInteger()) errors[k] = 'Use número inteiro'
  }

  switch (cfg.method) {
    case 'unit': {
      const q = field(raw, 'qty', errors, true, 'a quantidade')
      checkInt('qty', q)
      if (!q || errors.qty) return fail()
      const res = r(q, dec)
      return { ok: true, result: res.toFixed(), detail: `${fmt(res, dec)} ${cfg.unit}`, errors, empty: false }
    }
    case 'weight': {
      const g = field(raw, 'gross', errors, true, 'o peso')
      if (!g) return fail()
      const kg = r(w(g), dec)
      return { ok: true, result: kg.toFixed(), gross: kg.toFixed(), detail: '', errors, empty: false }
    }
    case 'weight_tare': {
      const g = field(raw, 'gross', errors, true, 'o peso bruto')
      let tareTotal: Decimal | null = null
      if (cfg.tareMode === 'container') {
        const t = field(raw, 'tare', errors, true, 'a tara do recipiente')
        const n = field(raw, 'containers', errors, true, 'a quantidade de recipientes')
        if (n && !n.isInteger()) errors.containers = 'Use número inteiro'
        else if (n && n.lt(1)) errors.containers = 'Informe ao menos 1 recipiente'
        if (t && n && !errors.containers) tareTotal = w(t).mul(n)
      } else {
        const t = field(raw, 'tare', errors, true, 'a tara')
        if (t) tareTotal = w(t)
      }
      if (!g || tareTotal == null || Object.keys(errors).length) return fail()
      const gk = w(g)
      const net = gk.minus(tareTotal)
      if (net.isNegative()) {
        errors.tare = 'Tara maior que o peso bruto'
        return fail('A tara é maior que o peso bruto.')
      }
      const netR = r(net, dec)
      const n = parseNum(raw.containers)
      const detail =
        cfg.tareMode === 'container' && n
          ? `${showW(gk)} − (${fmt(n, 0)} × ${showW(w(parseNum(raw.tare)!))}) = ${showW(netR)}`
          : `${showW(gk)} − ${showW(tareTotal)} = ${showW(netR)}`
      return { ok: true, result: netR.toFixed(), gross: gk.toFixed(), tare: tareTotal.toFixed(), detail, errors, empty: false }
    }
    case 'unit_weight': {
      const q = field(raw, 'qty', errors, true, 'a quantidade')
      const p = field(raw, 'unitWeight', errors, true, 'o peso individual')
      if (q && !q.isInteger()) errors.qty = 'Use número inteiro'
      if (!q || !p || Object.keys(errors).length) return fail()
      const pk = w(p)
      const total = r(q.mul(pk), dec)
      return { ok: true, result: total.toFixed(), detail: `${fmt(q, 0)} × ${showW(pk)} = ${showW(total)}`, errors, empty: false }
    }
    case 'combined': {
      const packs = field(raw, 'packs', errors, false, 'as embalagens')
      const size = field(raw, 'packSize', errors, true, 'o peso da embalagem')
      const open = field(raw, 'open', errors, false, 'a parte aberta')
      if (packs && !packs.isInteger()) errors.packs = 'Use número inteiro'
      if (Object.keys(errors).length) return fail()
      if (!packs && !open) {
        errors.packs = 'Informe fechadas e/ou aberta'
        return fail()
      }
      const closed = (packs ?? new Decimal(0)).mul(w(size!))
      const o = w(open ?? new Decimal(0))
      const total = r(closed.plus(o), dec)
      const detail = `${fmt(packs ?? new Decimal(0), 0)} × ${showW(w(size!))} + ${showW(o)} = ${showW(total)}`
      return { ok: true, result: total.toFixed(), detail, errors, empty: false }
    }
  }
}

export const cfgOf = (x: Pick<Entry, 'method' | 'decimals' | 'inputUnit' | 'tareMode' | 'unit'>): CalcConfig => ({
  method: x.method,
  decimals: x.decimals,
  inputUnit: x.inputUnit,
  tareMode: x.tareMode,
  unit: x.unit,
})

/** Valores pré-preenchidos de uma entrada nova, vindos da configuração do produto (nunca de contagens antigas). */
export function defaultRaw(p: Product): Record<string, string> {
  const raw: Record<string, string> = {}
  const show = (kg: string | null) => (kg == null ? '' : fromKg(new Decimal(kg), p.inputUnit).toFixed().replace('.', ','))
  if (p.method === 'weight_tare') {
    if (p.tare != null && p.tareMode !== 'manual') raw.tare = show(p.tare)
    if (p.tareMode === 'container') raw.containers = '1'
  }
  if (p.method === 'unit_weight') raw.unitWeight = show(p.unitWeight)
  if (p.method === 'combined') raw.packSize = show(p.packSize)
  return raw
}

export function newEntry(p: Product, sectorName: string): Entry {
  return {
    productId: p.id,
    productName: p.name,
    sectorId: p.sectorId,
    sectorName,
    method: p.method,
    unit: p.method === 'unit' ? p.unit : 'kg',
    decimals: p.decimals,
    inputUnit: p.inputUnit,
    tareMode: p.tareMode,
    raw: defaultRaw(p),
    done: false,
  }
}

/** Aplica o cálculo à entrada; mantém `done` só se o resultado for válido. */
export function applyCalc(e: Entry): Entry {
  const c = calculate(cfgOf(e), e.raw)
  if (!c.ok) return { ...e, done: false, result: undefined, gross: undefined, tare: undefined, detail: undefined, countedAt: undefined }
  return { ...e, result: c.result, gross: c.gross, tare: c.tare, detail: c.detail }
}
