export type Method = 'unit' | 'weight' | 'weight_tare' | 'unit_weight' | 'combined'
export type TareMode = 'fixed' | 'manual' | 'container'
export type WeightUnit = 'kg' | 'g'

export interface Sector {
  id: string
  name: string
  order: number
  freqDays: number | null // null = sem frequência definida
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface Product {
  id: string
  sectorId: string
  name: string
  order: number
  method: Method
  unit: string // rótulo da unidade do resultado (un, cx, pct, kg)
  decimals: number
  tareMode: TareMode
  tare: string | null // kg (decimal em string): tara fixa, ou tara por recipiente
  unitWeight: string | null // kg por unidade
  packSize: string | null // kg por embalagem fechada (combinada)
  inputUnit: WeightUnit // unidade em que os pesos são digitados
  freqDays: number | null // sobrescreve a do setor
  alertPercent: number | null // sobrescreve o limite global
  notes: string
  active: boolean
  favorite: boolean
  reviewed: boolean // false = método sugerido na importação, ainda não revisado
  createdAt: number
  updatedAt: number
}

export interface Entry {
  productId: string
  productName: string
  sectorId: string
  sectorName: string
  method: Method
  unit: string
  decimals: number
  inputUnit: WeightUnit
  tareMode: TareMode
  raw: Record<string, string> // exatamente o que foi digitado / pré-preenchido
  done: boolean
  result?: string // decimal em string, na unidade `unit`
  gross?: string // kg
  tare?: string // kg (tara total)
  detail?: string
  note?: string
  countedAt?: number
}

export interface Change {
  productId: string
  productName: string
  before: string | null
  after: string | null
  unit: string
}

export interface Session {
  id: string
  status: 'draft' | 'finished'
  startedAt: number
  finishedAt?: number
  responsible: string
  sectorIds: string[]
  sectorNames: string[]
  productIds: string[]
  entries: Record<string, Entry>
  notes?: string
  complete?: boolean
  referenceId?: string // contagem usada como referência (nunca copia valores)
  revisionOf?: string
  revisionNo?: number
  revisionReason?: string
  revisedAt?: number
  supersededBy?: string
  changes?: Change[]
  updatedAt: number
}

export interface Settings {
  storeName: string
  responsible: string
  alertPercent: number
  soonDays: number
  lastBackupAt: number | null
  seeded: boolean
}

export const METHOD_LABEL: Record<Method, string> = {
  unit: 'Por unidade',
  weight: 'Por peso',
  weight_tare: 'Peso com tara',
  unit_weight: 'Unidades × peso individual',
  combined: 'Combinada (fechadas + aberta)',
}
