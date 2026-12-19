import { normName } from './ids'
import type { Method, TareMode } from './types'

export interface Suggestion {
  method: Method
  unit: string
  decimals: number
  tareMode: TareMode
}

/**
 * Sugestão INICIAL de método para itens importados. É só um ponto de partida:
 * todo produto importado fica marcado como "revisar" até o usuário confirmar.
 */
export function suggestConfig(sectorName: string, productName: string): Suggestion {
  const s = normName(sectorName)
  const n = normName(productName)
  const unit: Suggestion = { method: 'unit', unit: 'un', decimals: 0, tareMode: 'manual' }
  if (/BEBIDAS|GELADEIRA/.test(s)) return unit
  if (/^(CX|LATA|600ML|2LT|RED BULL|AGUA)\b/.test(n)) return unit
  if (/(FREEZER|CAMARA FRIA|MAKELINE)/.test(s) && !/^(MASSA|OVO)\b/.test(n))
    return { method: 'weight_tare', unit: 'kg', decimals: 3, tareMode: 'manual' }
  return unit
}

const SMALL = new Set(['DE', 'DA', 'DO', 'E', 'C'])
export function prettySector(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && SMALL.has(w.toUpperCase()) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
    .replace(/^Camara/, 'Câmara')
    .replace(/^Mesa de Corte$/, 'Mesa de Corte')
}

/** Frequências informadas pelo usuário como exemplo; demais setores recebem 7 dias (editável). */
export function defaultFreq(sectorName: string): number {
  const n = normName(sectorName)
  if (n === 'ESTOQUE SECO' || n === 'FREEZER') return 7
  if (n === 'FRENTE DE LOJA') return 3
  if (n === 'GELADEIRA DE BEBIDAS') return 1
  return 7
}
