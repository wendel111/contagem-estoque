import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Archive, AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, ClipboardCheck, FileUp, History, Package, PlayCircle, Sparkles, Store } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { commitImport, saveSettings } from '../db/repo'
import { useSchedule, useSessions, useSettings, useStartCount } from '../hooks'
import { Button, Card, Chip, Field, Page, Progress, inputCls, useUi } from '../components/ui'
import { dayNum, fmtDate, fmtShort, fmtTime, fmtWeekday } from '../lib/dates'
import { buildPlan } from '../pdf/plan'
import seed from '../db/seed.json'

function Welcome() {
  const { toast } = useUi()
  const settings = useSettings()
  const [store, setStore] = useState('')
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const load = async () => {
    setBusy(true)
    try {
      const plan = buildPlan(seed as any, { sectors: [], products: [] })
      const r = await commitImport(plan)
      await saveSettings({ seeded: true, storeName: store.trim() || settings.storeName })
      toast(`${r.productsAdded} produtos em ${r.sectorsAdded} setores cadastrados`)
    } finally { setBusy(false) }
  }
  return (
    <Card className="p-5 space-y-4 anim-in">
      <div className="flex items-center gap-3">
        <div className="h-12 w-12 rounded-2xl bg-brand-600 text-white grid place-items-center"><Sparkles /></div>
        <div>
          <p className="font-bold text-lg leading-tight">Bem-vindo!</p>
          <p className="text-slate-500 text-sm">Vamos configurar sua primeira contagem.</p>
        </div>
      </div>
      <Field label="Nome da loja (aparece nos relatórios)">
        <input className={inputCls} value={store} onChange={(e) => setStore(e.target.value)} placeholder="Ex.: Pizzaria Fabri" />
      </Field>
      <Button full size="lg" onClick={load} disabled={busy} data-testid="seed-btn"><Package size={20} /> Usar minhas planilhas de referência</Button>
      <p className="text-xs text-slate-500 -mt-2">Cadastra os 8 setores e 166 produtos lidos dos seus 4 PDFs. Depois você edita, adiciona e remove à vontade.</p>
      <div className="flex gap-2">
        <Button variant="outline" full onClick={() => nav('/importar')}><FileUp size={18} /> Importar PDF</Button>
        <Button variant="ghost" full onClick={async () => { await saveSettings({ seeded: true, storeName: store.trim() || settings.storeName }); nav('/setores') }}>Começar vazio</Button>
      </div>
    </Card>
  )
}

export default function Dashboard() {
  const sch = useSchedule()
  const settings = useSettings()
  const sessions = useSessions()
  const start = useStartCount()
  const sectorsCount = useLiveQuery(() => db.sectors.count(), [])
  const nav = useNavigate()
  const now = Date.now()

  if (sectorsCount === 0 && !settings.seeded) return <Page title="Início"><Welcome /></Page>
  if (!sch.ready) return <Page title="Início"><div className="h-40" /></Page>

  const finished = sessions.filter((s) => s.status === 'finished' && !s.supersededBy)
  const today = dayNum(now)
  const doneToday = finished.filter((s) => s.finishedAt && dayNum(s.finishedAt) === today).length
  const drafts = sessions.filter((s) => s.status === 'draft').sort((a, b) => b.updatedAt - a.updatedAt)
  const lastSession = [...finished].sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0]
  const activeProducts = sch.products.filter((p) => p.active).length
  const pendingSectors = sch.bySector.filter((s) => s.late + s.pending > 0)
  const lateProducts = sch.bySector.reduce((n, s) => n + s.late, 0)
  const toReview = sch.products.filter((p) => p.active && !p.reviewed).length
  const upcoming = sch.bySector
    .filter((s) => s.nextTs != null && s.late + s.pending === 0)
    .sort((a, b) => a.nextDay! - b.nextDay!)
    .slice(0, 4)
  const d = new Date(now)

  const Stat = ({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: string }) => (
    <Card className="p-4">
      <div className={`h-9 w-9 rounded-xl grid place-items-center mb-2 ${tone}`}>{icon}</div>
      <div className="text-3xl font-extrabold tabular-nums leading-none">{value}</div>
      <div className="text-sm text-slate-500 mt-1">{label}</div>
    </Card>
  )

  return (
    <Page title={settings.storeName || 'Início'}>
      <p className="text-slate-500 -mt-1 capitalize">{fmtWeekday(now)}, {fmtDate(now)}</p>

      {drafts.map((dr) => {
        const total = dr.productIds.length
        const n = Object.values(dr.entries).filter((e) => e.done).length
        return (
          <Card key={dr.id} onClick={() => nav(`/contagem/${dr.id}`)} className="p-4 border-brand-200 bg-brand-50/60">
            <div className="flex items-center gap-3">
              <PlayCircle className="text-brand-600 shrink-0" size={32} />
              <div className="flex-1 min-w-0">
                <p className="font-bold">{dr.revisionOf ? 'Revisão em andamento' : 'Contagem em andamento'}</p>
                <p className="text-sm text-slate-600 truncate">{dr.sectorNames.join(', ')} · {n} de {total}</p>
                <div className="mt-2"><Progress value={(n / Math.max(1, total)) * 100} /></div>
              </div>
              <ChevronRight className="text-slate-400" />
            </div>
          </Card>
        )
      })}

      {finished.length > 0 && (!settings.lastBackupAt || now - settings.lastBackupAt > 7 * 86400000) && (
        <Link to="/backup" className="block">
          <Card className="p-3.5 flex items-center gap-3 border-brand-200 bg-brand-50/60" data-testid="backup-reminder">
            <Archive className="text-brand-600 shrink-0" size={22} />
            <p className="text-sm text-slate-800 flex-1">{settings.lastBackupAt ? 'Faz mais de 7 dias do último backup.' : 'Você ainda não fez backup.'} Se o navegador limpar os dados do site, as contagens se perdem. <b>Toque para salvar um backup.</b></p>
            <ChevronRight className="text-slate-400" size={18} />
          </Card>
        </Link>
      )}

      {toReview > 0 && (
        <Link to="/produtos?revisar=1" className="block">
          <Card className="p-3.5 flex items-center gap-3 border-amber-200 bg-amber-50">
            <AlertTriangle className="text-amber-600 shrink-0" size={22} />
            <p className="text-sm text-amber-900 flex-1"><b>{toReview} produtos</b> com método de contagem sugerido. Confira como cada um é contado.</p>
            <ChevronRight className="text-amber-500" size={18} />
          </Card>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat icon={<Package size={20} />} label="Produtos cadastrados" value={activeProducts} tone="bg-brand-50 text-brand-600" />
        <Stat icon={<CheckCircle2 size={20} />} label="Contagens hoje" value={doneToday} tone="bg-emerald-50 text-emerald-600" />
        <Stat icon={<ClipboardCheck size={20} />} label="Setores pendentes" value={pendingSectors.length} tone="bg-amber-50 text-amber-600" />
        <Stat icon={<AlertTriangle size={20} />} label="Produtos atrasados" value={lateProducts} tone="bg-red-50 text-red-600" />
      </div>

      <section>
        <h2 className="font-bold text-lg mb-2">Contar hoje</h2>
        {pendingSectors.length === 0 ? (
          <Card className="p-5 text-center">
            <CheckCircle2 className="mx-auto text-emerald-500 mb-2" size={36} />
            <p className="font-bold">Tudo em dia!</p>
            <p className="text-sm text-slate-500">Nenhum setor precisa de contagem agora.</p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {pendingSectors.map((s) => {
              const total = s.products.length
              const okPct = ((total - s.late - s.pending) / Math.max(1, total)) * 100
              return (
                <Card key={s.sector.id} className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-bold truncate">{s.sector.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {s.late > 0 && <Chip tone="red">{s.late} atrasado{s.late > 1 ? 's' : ''}</Chip>}
                        {s.pending > 0 && <Chip tone="amber">{s.pending} pendente{s.pending > 1 ? 's' : ''}</Chip>}
                        {s.soon > 0 && <Chip tone="blue">{s.soon} vence logo</Chip>}
                      </div>
                    </div>
                    <Button size="md" onClick={() => start([s.sector.id])} data-testid={`count-${s.sector.name}`}>Contar</Button>
                  </div>
                  <div className="mt-3"><Progress value={okPct} tone="green" /></div>
                  <p className="text-xs text-slate-500 mt-1.5">{s.lastAt ? `Última contagem: ${fmtDate(s.lastAt)}` : 'Nunca contado'}</p>
                </Card>
              )
            })}
            {pendingSectors.length > 1 && (
              <Button variant="soft" full onClick={() => start(pendingSectors.map((s) => s.sector.id), { onlyIds: pendingSectors.flatMap((s) => s.needs.map((p) => p.id)) })}>
                Contar todos os pendentes de uma vez
              </Button>
            )}
          </div>
        )}
      </section>

      {upcoming.length > 0 && (
        <section>
          <h2 className="font-bold text-lg mb-2">Próximas contagens</h2>
          <Card className="divide-y divide-slate-100">
            {upcoming.map((s) => {
              const diff = s.nextDay! - today
              return (
                <div key={s.sector.id} className="flex items-center gap-3 px-4 py-3">
                  <CalendarClock size={20} className="text-brand-600" />
                  <span className="flex-1 font-semibold truncate">{s.sector.name}</span>
                  <span className="text-sm text-slate-500">{diff === 1 ? 'amanhã' : `em ${diff} dias`} · {fmtShort(s.nextTs!)}</span>
                </div>
              )
            })}
          </Card>
        </section>
      )}

      <section>
        <h2 className="font-bold text-lg mb-2">Última contagem</h2>
        {lastSession ? (
          <Card onClick={() => nav(`/historico/${lastSession.id}`)} className="p-4 flex items-center gap-3">
            <History className="text-brand-600" />
            <div className="flex-1 min-w-0">
              <p className="font-bold">{fmtDate(lastSession.finishedAt!)} às {fmtTime(lastSession.finishedAt!)}</p>
              <p className="text-sm text-slate-500 truncate">{lastSession.sectorNames.join(', ')} · {Object.keys(lastSession.entries).length} produtos</p>
            </div>
            <ChevronRight className="text-slate-400" />
          </Card>
        ) : (
          <Card className="p-4 text-slate-500 text-sm flex items-center gap-2"><Store size={18} /> Nenhuma contagem finalizada ainda.</Card>
        )}
      </section>
    </Page>
  )
}
