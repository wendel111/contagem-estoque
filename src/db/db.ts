import Dexie, { type Table } from 'dexie'
import type { Product, Sector, Session, Settings } from '../lib/types'

export interface Snapshot {
  id: string
  createdAt: number
  reason: string
  data: string // JSON do backup
}

class AppDB extends Dexie {
  sectors!: Table<Sector, string>
  products!: Table<Product, string>
  sessions!: Table<Session, string>
  settings!: Table<{ key: string; value: any }, string>
  snapshots!: Table<Snapshot, string>

  constructor(name = 'contagem-estoque') {
    super(name)
    this.version(1).stores({
      sectors: 'id, order',
      products: 'id, sectorId, active, favorite',
      sessions: 'id, status, finishedAt, revisionOf, supersededBy',
      settings: 'key',
      snapshots: 'id, createdAt',
    })
  }
}

export const db = new AppDB()

export const DEFAULT_SETTINGS: Settings = {
  storeName: 'Minha Loja',
  responsible: '',
  alertPercent: 20,
  soonDays: 1,
  lastBackupAt: null,
  seeded: false,
}
