import { dayNum } from './dates'
import type { Product, Sector } from './types'

export type DueState = 'none' | 'never' | 'late' | 'today' | 'soon' | 'ok'

export interface Due {
  state: DueState
  freqDays: number | null
  lastAt: number | null
  dueDay: number | null // dayNum
  daysLate: number // >0 se atrasado
  daysUntil: number // dias até vencer (negativo = atrasado)
}

export const effectiveFreq = (p: Pick<Product, 'freqDays'>, s: Pick<Sector, 'freqDays'> | undefined) =>
  p.freqDays ?? s?.freqDays ?? null

/**
 * Estado da contagem periódica de um produto.
 * - sem frequência -> 'none'
 * - nunca contado -> 'never' (pendente)
 * - vencida (hoje > próxima) -> 'late'; vence hoje -> 'today'
 * - contado hoje -> 'ok' sempre
 * - vence dentro de `soonDays` -> 'soon'
 */
export function dueOf(freq: number | null, lastAt: number | null, now: number, soonDays = 1): Due {
  if (freq == null || freq <= 0) return { state: 'none', freqDays: null, lastAt, dueDay: null, daysLate: 0, daysUntil: 0 }
  if (lastAt == null) return { state: 'never', freqDays: freq, lastAt: null, dueDay: null, daysLate: 0, daysUntil: 0 }
  const today = dayNum(now)
  const lastDay = dayNum(lastAt)
  const dueDay = lastDay + freq
  const daysUntil = dueDay - today
  let state: DueState
  if (lastDay === today) state = 'ok'
  else if (daysUntil < 0) state = 'late'
  else if (daysUntil === 0) state = 'today'
  else if (daysUntil <= soonDays) state = 'soon'
  else state = 'ok'
  return { state, freqDays: freq, lastAt, dueDay, daysLate: Math.max(0, -daysUntil), daysUntil }
}

export const needsCount = (s: DueState) => s === 'never' || s === 'late' || s === 'today'
