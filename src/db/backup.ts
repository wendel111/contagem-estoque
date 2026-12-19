import { db, DEFAULT_SETTINGS } from './db'
import { saveSettings } from './repo'
import { uid } from '../lib/ids'

export const BACKUP_APP = 'contagem-estoque'
export const BACKUP_VERSION = 1

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function collect() {
  const settingsRow = await db.settings.get('app')
  return {
    settings: { ...DEFAULT_SETTINGS, ...(settingsRow?.value ?? {}) },
    sectors: await db.sectors.toArray(),
    products: await db.products.toArray(),
    sessions: await db.sessions.toArray(),
  }
}

export async function exportBackup(): Promise<{ json: string; counts: { sectors: number; products: number; sessions: number } }> {
  const data = await collect()
  const payload = JSON.stringify(data)
  const file = { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: Date.now(), checksum: await sha256(payload), data: JSON.parse(payload) }
  return { json: JSON.stringify(file), counts: { sectors: data.sectors.length, products: data.products.length, sessions: data.sessions.length } }
}

export interface BackupInfo { exportedAt: number; sectors: number; products: number; sessions: number; drafts: number }

/** Valida estrutura e checksum antes de tocar em qualquer dado. */
export async function inspectBackup(text: string): Promise<{ file: any; info: BackupInfo }> {
  let file: any
  try { file = JSON.parse(text) } catch { throw new Error('Arquivo inválido: não é um backup deste aplicativo (JSON ilegível).') }
  if (file?.app !== BACKUP_APP) throw new Error('Arquivo inválido: não é um backup deste aplicativo.')
  if (file.version > BACKUP_VERSION) throw new Error('Backup de versão mais nova do aplicativo.')
  const d = file.data
  if (!d || !Array.isArray(d.sectors) || !Array.isArray(d.products) || !Array.isArray(d.sessions)) throw new Error('Backup incompleto ou corrompido.')
  if (file.checksum && file.checksum !== (await sha256(JSON.stringify(d)))) throw new Error('Backup corrompido: a verificação de integridade falhou.')
  return { file, info: { exportedAt: file.exportedAt, sectors: d.sectors.length, products: d.products.length, sessions: d.sessions.length, drafts: d.sessions.filter((s: any) => s.status === 'draft').length } }
}

export async function makeSnapshot(reason: string) {
  const { json } = await exportBackup()
  await db.snapshots.add({ id: uid(), createdAt: Date.now(), reason, data: json })
  const all = await db.snapshots.orderBy('createdAt').toArray()
  for (const s of all.slice(0, Math.max(0, all.length - 5))) await db.snapshots.delete(s.id)
}

/**
 * replace: substitui tudo (antes guarda um ponto de restauração automático).
 * merge: só adiciona registros com id inexistente; nada existente é sobrescrito.
 */
export async function restoreBackup(file: any, mode: 'replace' | 'merge') {
  const d = file.data
  if (mode === 'replace') await makeSnapshot('Antes de restaurar backup')
  await db.transaction('rw', [db.sectors, db.products, db.sessions, db.settings], async () => {
    if (mode === 'replace') {
      await db.sectors.clear(); await db.products.clear(); await db.sessions.clear()
      await db.sectors.bulkPut(d.sectors); await db.products.bulkPut(d.products); await db.sessions.bulkPut(d.sessions)
      await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } })
    } else {
      for (const [table, rows] of [[db.sectors, d.sectors], [db.products, d.products], [db.sessions, d.sessions]] as const) {
        const have = new Set((await (table as any).toCollection().primaryKeys()) as string[])
        await (table as any).bulkAdd(rows.filter((r: any) => !have.has(r.id)))
      }
    }
  })
}

export async function restoreSnapshot(id: string) {
  const s = await db.snapshots.get(id)
  if (!s) throw new Error('Ponto de restauração não encontrado')
  const { file } = await inspectBackup(s.data)
  await restoreBackup(file, 'replace')
}
