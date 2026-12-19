import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { SpellCheck, Archive, ChevronRight, Download, FileText, FileUp, Layers, Search, Settings as SettingsIcon, ShieldCheck, Smartphone, Upload } from 'lucide-react'
import { db } from '../db/db'
import { saveSettings } from '../db/repo'
import { exportBackup, inspectBackup, restoreBackup, restoreSnapshot, type BackupInfo } from '../db/backup'
import { useLastMap, useProducts, useSectors, useSettings } from '../hooks'
import { Button, Card, Field, Page, Sheet, inputCls, useUi } from '../components/ui'
import { PdfActions, downloadBlob } from '../components/PdfActions'
import { buildConsolidatedPdf } from '../pdf/report'
import { fmtDateTime, fmtDate } from '../lib/dates'
import { parseNum } from '../lib/num'

export function More() {
  const nav = useNavigate()
  const Item = ({ icon, label, sub, to }: { icon: React.ReactNode; label: string; sub: string; to: string }) => (
    <Card onClick={() => nav(to)} className="p-4 flex items-center gap-3">
      <div className="h-11 w-11 rounded-xl bg-brand-50 text-brand-600 grid place-items-center">{icon}</div>
      <div className="flex-1"><p className="font-bold">{label}</p><p className="text-sm text-slate-500">{sub}</p></div>
      <ChevronRight className="text-slate-400" />
    </Card>
  )
  return (
    <Page title="Mais">
      <Item to="/buscar" icon={<Search />} label="Buscar produto" sub="Em todos os setores" />
      <Item to="/consolidado" icon={<FileText />} label="Relatório consolidado" sub="Todos os setores em um PDF" />
      <Item to="/importar" icon={<FileUp />} label="Importar PDF" sub="Cadastrar setores e produtos" />
      <Item to="/corrigir-nomes" icon={<SpellCheck />} label="Corrigir nomes" sub="Acentos e grafia dos produtos importados" />
      <Item to="/setores" icon={<Layers />} label="Setores e frequências" sub="Quando contar cada setor" />
      <Item to="/backup" icon={<Archive />} label="Backup e restauração" sub="Exportar e recuperar seus dados" />
      <Item to="/config" icon={<SettingsIcon />} label="Configurações" sub="Loja, responsável e alertas" />
    </Page>
  )
}

export function SearchPage() {
  const nav = useNavigate()
  const products = useProducts()
  const sectors = useSectors()
  const last = useLastMap()
  const [q, setQ] = useState('')
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const res = q.trim() ? products.filter((p) => norm(p.name).includes(norm(q))).slice(0, 60) : products.filter((p) => p.favorite)
  return (
    <Page title="Buscar" back={() => nav(-1)}>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome do produto…" aria-label="Buscar" className={inputCls} data-testid="global-search" />
      {!q.trim() && <p className="text-sm text-slate-500">Favoritos {res.length === 0 && '— nenhum ainda. Toque na ★ de um produto para favoritar.'}</p>}
      <Card className="divide-y divide-slate-100">
        {res.map((p) => (
          <button key={p.id} className="w-full text-left px-4 py-3 flex items-center gap-3" onClick={() => nav(`/produtos/${p.id}`)} data-testid="search-result">
            <div className="flex-1 min-w-0"><p className="font-semibold truncate">{p.name}</p><p className="text-xs text-slate-500">{sectors.find((s) => s.id === p.sectorId)?.name}{last?.get(p.id) ? ` · última contagem ${fmtDate(last.get(p.id)!.at)}` : ' · nunca contado'}</p></div>
            <ChevronRight className="text-slate-300" size={18} />
          </button>
        ))}
        {q.trim() && res.length === 0 && <p className="p-6 text-center text-slate-500">Nenhum produto encontrado.</p>}
      </Card>
    </Page>
  )
}

export function Consolidated() {
  const nav = useNavigate()
  const sectors = useSectors()
  const products = useProducts()
  const last = useLastMap()
  const settings = useSettings()
  const counted = products.filter((p) => p.active && last?.has(p.id)).length
  return (
    <Page title="Relatório consolidado" back={() => nav(-1)}>
      <Card className="p-4 space-y-1">
        <p className="font-bold">Todos os setores em um documento</p>
        <p className="text-sm text-slate-600">Traz a última contagem de cada produto, com a data em que foi feita. Produtos nunca contados aparecem como “Não contado”.</p>
        <p className="text-sm text-slate-500">{counted} de {products.filter((p) => p.active).length} produtos com contagem.</p>
      </Card>
      {last ? <PdfActions title="Relatório consolidado" filename={`consolidado-${new Date().toISOString().slice(0, 10)}.pdf`} make={() => buildConsolidatedPdf({ sectors, products, last, settings })} /> : null}
    </Page>
  )
}

export function Settings() {
  const nav = useNavigate()
  const { toast } = useUi()
  const s = useSettings()
  const [store, setStore] = useState('')
  const [resp, setResp] = useState('')
  const [alertP, setAlertP] = useState('')
  const [soon, setSoon] = useState('')
  const loaded = useRef(false)
  useEffect(() => { if (!loaded.current && s) { loaded.current = true; setStore(s.storeName); setResp(s.responsible); setAlertP(String(s.alertPercent)); setSoon(String(s.soonDays)) } }, [s])
  const save = async () => {
    const a = parseNum(alertP), d = parseNum(soon)
    if (!store.trim()) return toast('Informe o nome da loja', 'err')
    if (!a || a.lte(0)) return toast('Limite de alerta inválido', 'err')
    if (!d || !d.isInteger()) return toast('Dias de aviso inválido', 'err')
    await saveSettings({ storeName: store.trim(), responsible: resp.trim(), alertPercent: a.toNumber(), soonDays: d.toNumber() })
    toast('Configurações salvas')
    nav(-1)
  }
  return (
    <Page title="Configurações" back={() => nav(-1)}>
      <Card className="p-4 space-y-4">
        <Field label="Nome da loja (nos relatórios)"><input className={inputCls} value={store} onChange={(e) => setStore(e.target.value)} data-testid="cfg-store" /></Field>
        <Field label="Responsável padrão"><input className={inputCls} value={resp} onChange={(e) => setResp(e.target.value)} /></Field>
        <Field label="Limite de alerta nas comparações (%)" hint="Diferenças iguais ou acima disso ficam destacadas. Cada produto pode ter um limite próprio."><input className={inputCls} inputMode="decimal" value={alertP} onChange={(e) => setAlertP(e.target.value)} data-testid="cfg-alert" /></Field>
        <Field label="Avisar “vence logo” com quantos dias de antecedência" hint="Para contagens periódicas."><input className={inputCls} inputMode="numeric" value={soon} onChange={(e) => setSoon(e.target.value)} /></Field>
      </Card>
      <Button full size="lg" onClick={save} data-testid="cfg-save">Salvar</Button>
      <InstallHint />
    </Page>
  )
}

function InstallHint() {
  const [ev, setEv] = useState<any>(null)
  useEffect(() => { const h = (e: Event) => { e.preventDefault(); setEv(e) }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h) }, [])
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
  if (standalone) return <p className="text-sm text-emerald-700 flex items-center gap-2"><Smartphone size={16} /> Instalado como aplicativo.</p>
  return (
    <Card className="p-4 space-y-2">
      <p className="font-bold flex items-center gap-2"><Smartphone size={18} /> Instalar no celular</p>
      {ev ? <Button full onClick={() => ev.prompt()}>Adicionar à tela inicial</Button> : <p className="text-sm text-slate-600">No Chrome do Android: menu ⋮ › “Instalar aplicativo” (ou “Adicionar à tela inicial”). Depois ele abre em tela cheia e funciona sem internet.</p>}
    </Card>
  )
}

export function Backup() {
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const s = useSettings()
  const snaps = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), []) ?? []
  const stats = useLiveQuery(async () => ({ sectors: await db.sectors.count(), products: await db.products.count(), sessions: await db.sessions.count() }), [])
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ file: any; info: BackupInfo } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted) }, [])

  const doExport = async () => {
    const { json } = await exportBackup()
    const name = `backup-estoque-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
    downloadBlob(new Blob([json], { type: 'application/json' }), name)
    await saveSettings({ lastBackupAt: Date.now() })
    toast('Backup baixado. Guarde o arquivo em local seguro (Drive, WhatsApp, e-mail).')
  }
  const pick = async (f?: File) => {
    if (!f) return
    try { setPending(await inspectBackup(await f.text())) } catch (e: any) { toast(e.message, 'err') }
    if (input.current) input.current.value = ''
  }
  const apply = async (mode: 'replace' | 'merge') => {
    if (!pending) return
    if (mode === 'replace' && !(await confirm({ title: 'Substituir todos os dados?', message: 'Os dados atuais serão trocados pelos do backup. Antes disso o app guarda um ponto de restauração automático para você poder desfazer.', confirmLabel: 'Substituir', danger: true }))) return
    try { await restoreBackup(pending.file, mode); toast(mode === 'replace' ? 'Backup restaurado' : 'Dados do backup adicionados'); setPending(null) } catch (e: any) { toast('Falha ao restaurar: ' + e.message, 'err') }
  }
  return (
    <Page title="Backup e restauração" back={() => nav(-1)}>
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-3"><ShieldCheck className="text-emerald-600" /><div><p className="font-bold">Seus dados ficam neste aparelho</p><p className="text-sm text-slate-500">{stats ? `${stats.products} produtos · ${stats.sessions} contagens` : ''}</p></div></div>
        <p className="text-sm text-slate-600">Último backup: <b>{s.lastBackupAt ? fmtDateTime(s.lastBackupAt) : 'nunca'}</b>. Faça backup de vez em quando e guarde o arquivo fora do celular.</p>
        {persisted === false && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">O navegador ainda não garantiu armazenamento permanente. Instale o app na tela inicial e mantenha backups em dia.</p>}
        <Button full size="lg" onClick={doExport} data-testid="backup-export"><Download size={20} /> Exportar backup</Button>
      </Card>
      <Card className="p-4 space-y-3">
        <p className="font-bold">Restaurar de um arquivo</p>
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="backup-input" />
        <Button full variant="outline" onClick={() => input.current?.click()}><Upload size={18} /> Escolher arquivo de backup</Button>
      </Card>
      {snaps.length > 0 && (
        <Card className="p-4 space-y-2">
          <p className="font-bold">Pontos de restauração automáticos</p>
          <p className="text-xs text-slate-500">Criados antes de cada restauração, para você poder desfazer.</p>
          {snaps.map((sn) => (
            <div key={sn.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{fmtDateTime(sn.createdAt)} · {sn.reason}</span>
              <Button size="sm" variant="soft" onClick={async () => { if (await confirm({ title: 'Voltar a este ponto?', message: 'Os dados atuais serão substituídos (um novo ponto de restauração será criado).', confirmLabel: 'Voltar' })) { await restoreSnapshot(sn.id); toast('Restaurado') } }}>Restaurar</Button>
            </div>
          ))}
        </Card>
      )}
      <Sheet open={!!pending} onClose={() => setPending(null)} title="Backup encontrado">
        {pending && (
          <>
            <div className="rounded-xl bg-slate-50 p-3 text-[15px]">
              Gerado em <b>{fmtDateTime(pending.info.exportedAt)}</b><br />
              {pending.info.sectors} setores · {pending.info.products} produtos · {pending.info.sessions} contagens{pending.info.drafts ? ` (${pending.info.drafts} rascunho)` : ''}
            </div>
            <Button full size="lg" onClick={() => apply('merge')} data-testid="restore-merge">Adicionar o que falta (mesclar)</Button>
            <p className="text-xs text-slate-500 -mt-2">Não altera nada que já existe aqui.</p>
            <Button full variant="danger" onClick={() => apply('replace')} data-testid="restore-replace">Substituir tudo pelo backup</Button>
          </>
        )}
      </Sheet>
    </Page>
  )
}
