import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeftRight, ChevronRight, ClipboardList, FilePenLine, History as HistoryIcon, Repeat } from 'lucide-react'
import { db } from '../db/db'
import { reviseSession } from '../db/repo'
import { useSessions, useSettings, useStartCount } from '../hooks'
import { Button, Card, Chip, Empty, Field, Page, Sheet, inputCls, useUi } from '../components/ui'
import { PdfActions } from '../components/PdfActions'
import { buildSessionPdf } from '../pdf/report'
import { fmt, fmtSigned } from '../lib/num'
import { fmtDate, fmtDateTime, fmtTime } from '../lib/dates'
import { compareSessions } from '../lib/compare'
import type { Session } from '../lib/types'

export const sessionTitle = (s: Session) => `${fmtDate(s.finishedAt ?? s.startedAt)} ${fmtTime(s.finishedAt ?? s.startedAt)} · ${s.sectorNames.join(', ')}`
const statusChips = (s: Session) => (
  <>
    {s.complete ? <Chip tone="green">Completa</Chip> : <Chip tone="amber">Parcial</Chip>}
    {s.revisionOf && <Chip tone="blue">Revisão {s.revisionNo}</Chip>}
    {s.supersededBy && <Chip>Substituída por revisão</Chip>}
  </>
)

export function History() {
  const sessions = useSessions()
  const nav = useNavigate()
  const [all, setAll] = useState(false)
  const list = sessions.filter((s) => s.status === 'finished' && (all || !s.supersededBy)).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
  const hasSuperseded = sessions.some((s) => s.supersededBy)
  return (
    <Page title="Histórico" right={<Button variant="soft" size="sm" onClick={() => nav('/comparar')}><ArrowLeftRight size={16} /> Comparar</Button>}>
      {list.length === 0 && <Empty icon={<HistoryIcon size={30} />} title="Nenhuma contagem finalizada" text="Quando você finalizar uma contagem, ela aparece aqui para consulta, PDF e comparação." />}
      <div className="space-y-2.5">
        {list.map((s) => (
          <Card key={s.id} onClick={() => nav(`/historico/${s.id}`)} className={`p-4 flex items-center gap-3 ${s.supersededBy ? 'opacity-70' : ''}`} data-testid="history-item">
            <div className="flex-1 min-w-0">
              <p className="font-bold">{fmtDate(s.finishedAt!)} · {fmtTime(s.finishedAt!)}</p>
              <p className="text-sm text-slate-600 truncate">{s.sectorNames.join(', ')}</p>
              <p className="text-xs text-slate-500 mt-0.5">{s.responsible || 'Sem responsável'} · {Object.keys(s.entries).length} produtos</p>
              <div className="flex gap-1.5 mt-2 flex-wrap">{statusChips(s)}</div>
            </div>
            <ChevronRight className="text-slate-400" />
          </Card>
        ))}
      </div>
      {hasSuperseded && <button className="text-sm text-brand-600 font-semibold" onClick={() => setAll(!all)}>{all ? 'Ocultar originais corrigidos' : 'Mostrar originais corrigidos'}</button>}
    </Page>
  )
}

export function SessionDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useUi()
  const settings = useSettings()
  const start = useStartCount()
  const sess = useLiveQuery(async () => (await db.sessions.get(id!)) ?? null, [id])
  const all = useSessions()
  const [reason, setReason] = useState('')
  const [rev, setRev] = useState(false)

  if (sess === undefined) return <Page title="Contagem"><div className="h-40" /></Page>
  if (sess === null) return <Page title="Contagem" back={() => nav('/historico')}><Card className="p-6 text-center">Contagem não encontrada.</Card></Page>
  if (sess.status === 'draft') { nav(`/contagem/${sess.id}`, { replace: true }); return null }
  const s = sess
  const bySector = new Map<string, Session['entries'][string][]>()
  for (const pid of s.productIds) { const e = s.entries[pid]; if (e?.done) { if (!bySector.has(e.sectorName)) bySector.set(e.sectorName, []); bySector.get(e.sectorName)!.push(e) } }
  const original = s.revisionOf ? all.find((x) => x.id === s.revisionOf) : undefined
  const newer = s.supersededBy ? all.find((x) => x.id === s.supersededBy) : undefined
  const prev = all.filter((x) => x.status === 'finished' && !x.supersededBy && x.id !== s.id && (x.finishedAt ?? 0) < (s.finishedAt ?? 0) && x.sectorIds.some((i) => s.sectorIds.includes(i))).sort((a, b) => b.finishedAt! - a.finishedAt!)[0]
  const filename = `contagem-${new Date(s.finishedAt!).toISOString().slice(0, 10)}${s.revisionNo ? `-rev${s.revisionNo}` : ''}.pdf`

  const doRevise = async () => {
    if (!reason.trim()) return toast('Informe o motivo da correção.', 'err')
    try { const r = await reviseSession(s.id, reason.trim()); setRev(false); nav(`/contagem/${r.id}`) } catch (e: any) { toast(e.message, 'err') }
  }

  return (
    <Page title="Contagem" back={() => nav('/historico')}>
      <Card className="p-4 space-y-2">
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <p className="text-xl font-extrabold">{fmtDate(s.finishedAt!)} · {fmtTime(s.finishedAt!)}</p>
            <p className="text-slate-600">{s.sectorNames.join(', ')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">{statusChips(s)}</div>
        <p className="text-sm text-slate-500">Responsável: <b className="text-slate-700">{s.responsible || '—'}</b> · {Object.keys(s.entries).length} de {s.productIds.length} produtos</p>
        {s.notes && <p className="text-sm bg-slate-50 rounded-lg p-2.5">{s.notes}</p>}
        {original && <button className="text-sm text-brand-600 font-semibold" onClick={() => nav(`/historico/${original.id}`)}>Ver registro original (preservado)</button>}
        {newer && <button className="text-sm text-brand-600 font-semibold" onClick={() => nav(`/historico/${newer.id}`)}>Ver revisão {newer.revisionNo} (vigente)</button>}
      </Card>

      {s.revisionOf && (
        <Card className="p-4 bg-amber-50 border-amber-200 space-y-2" data-testid="revision-info">
          <p className="font-bold text-amber-900">Revisão {s.revisionNo} · {s.revisedAt ? fmtDateTime(s.revisedAt) : ''}</p>
          <p className="text-sm text-amber-900">Motivo: {s.revisionReason}</p>
          {s.changes && s.changes.length > 0 ? (
            <ul className="text-sm space-y-1">
              {s.changes.map((c) => <li key={c.productId}><b>{c.productName}:</b> {c.before == null ? '—' : fmt(c.before, 3)} → {c.after == null ? '—' : fmt(c.after, 3)} {c.unit}</li>)}
            </ul>
          ) : <p className="text-sm">Nenhum valor foi alterado.</p>}
        </Card>
      )}

      <section>
        <h2 className="font-bold mb-2">Relatório em PDF</h2>
        <PdfActions title="Relatório da contagem" filename={filename} make={() => buildSessionPdf(s, settings)} />
      </section>

      <div className="grid grid-cols-2 gap-2">
        {!s.supersededBy && <Button variant="outline" onClick={() => setRev(true)} data-testid="revise-btn"><FilePenLine size={18} /> Corrigir</Button>}
        <Button variant="outline" onClick={() => prev ? nav(`/comparar?a=${prev.id}&b=${s.id}`) : nav(`/comparar?b=${s.id}`)}><ArrowLeftRight size={18} /> Comparar</Button>
        <Button variant="outline" className="col-span-2" onClick={() => start(s.sectorIds, { referenceId: s.id })} data-testid="duplicate-btn"><Repeat size={18} /> Nova contagem usando esta como referência</Button>
      </div>

      {[...bySector].map(([name, list]) => (
        <section key={name}>
          <h2 className="text-xs font-bold uppercase tracking-wide text-brand-700 mb-2">{name}</h2>
          <Card className="divide-y divide-slate-100">
            {list.map((e) => (
              <div key={e.productId} className="px-4 py-3" data-testid="entry-row">
                <div className="flex items-baseline gap-2">
                  <span className="flex-1 font-semibold">{e.productName}</span>
                  <span className="font-extrabold tabular-nums">{fmt(e.result, e.decimals)} <span className="text-slate-500 font-semibold text-sm">{e.unit}</span></span>
                </div>
                {['weight_tare', 'unit_weight', 'combined'].includes(e.method) && <p className="text-xs text-slate-500 mt-0.5">{e.detail}</p>}
                {e.note && <p className="text-xs text-amber-700 mt-0.5">Obs.: {e.note}</p>}
              </div>
            ))}
          </Card>
        </section>
      ))}

      <Sheet open={rev} onClose={() => setRev(false)} title="Corrigir contagem" footer={<Button full size="lg" onClick={doRevise} data-testid="revise-confirm">Criar revisão</Button>}>
        <p className="text-sm text-slate-600">A contagem original será <b>preservada</b>. Você edita uma cópia (revisão) e o histórico registra o que mudou.</p>
        <Field label="Motivo da correção"><textarea className={`${inputCls} h-24 py-3`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: digitei 24 em vez de 42" data-testid="revise-reason" /></Field>
      </Sheet>
    </Page>
  )
}

export function Compare() {
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const sessions = useSessions()
  const settings = useSettings()
  const products = useLiveQuery(() => db.products.toArray(), []) ?? []
  const [onlyAlerts, setOnlyAlerts] = useState(false)
  const fin = sessions.filter((s) => s.status === 'finished' && !s.supersededBy).sort((a, b) => b.finishedAt! - a.finishedAt!)
  const bId = sp.get('b') ?? fin[0]?.id
  const B = fin.find((s) => s.id === bId) ?? sessions.find((s) => s.id === bId)
  const aAuto = B ? fin.filter((x) => x.id !== B.id && x.finishedAt! < B.finishedAt! && x.sectorIds.some((i) => B.sectorIds.includes(i)))[0] : undefined
  const aId = sp.get('a') ?? aAuto?.id
  const A = sessions.find((s) => s.id === aId)

  if (fin.length < 2) return <Page title="Comparar contagens" back={() => nav(-1)}><Empty icon={<ArrowLeftRight size={30} />} title="É preciso ter duas contagens" text="Finalize pelo menos duas contagens para compará-las." /></Page>
  const per = Object.fromEntries(products.map((p) => [p.id, p.alertPercent]))
  const rows = A && B ? compareSessions(A, B, settings.alertPercent, per) : []
  const alerts = rows.filter((r) => r.flag === 'alert').length
  const shown = onlyAlerts ? rows.filter((r) => r.flag === 'alert') : rows
  const sel = (label: string, val: string | undefined, key: 'a' | 'b') => (
    <Field label={label}>
      <select className={inputCls} value={val ?? ''} onChange={(e) => { const n = new URLSearchParams(sp); n.set(key, e.target.value); if (!n.get('a')) n.set('a', aId ?? ''); if (!n.get('b')) n.set('b', bId ?? ''); setSp(n) }} data-testid={`cmp-${key}`}>
        <option value="" disabled>Escolha…</option>
        {sessions.filter((s) => s.status === 'finished').sort((a, b) => b.finishedAt! - a.finishedAt!).map((s) => <option key={s.id} value={s.id}>{sessionTitle(s)}{s.supersededBy ? ' (original)' : ''}</option>)}
      </select>
    </Field>
  )
  const dec = (r: (typeof rows)[number]) => Math.max(r.decimals, r.unit === 'kg' ? 3 : 0)
  return (
    <Page title="Comparar contagens" back={() => nav(-1)} wide>
      <Card className="p-4 space-y-3">
        {sel('Contagem anterior', A?.id, 'a')}
        {sel('Contagem atual', B?.id, 'b')}
      </Card>
      {A && B ? (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <Chip tone={alerts ? 'amber' : 'green'}>{alerts} diferença{alerts === 1 ? '' : 's'} expressiva{alerts === 1 ? '' : 's'} (≥ {settings.alertPercent}%)</Chip>
            <label className="ml-auto text-sm flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} /> Só expressivas</label>
          </div>
          <Card className="overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 px-4 py-2 bg-slate-50 text-xs font-bold text-slate-500 uppercase">
              <span>Produto</span><span className="text-right">Anterior</span><span className="text-right">Atual</span><span className="text-right">Diferença</span>
            </div>
            <div className="divide-y divide-slate-100">
              {shown.map((r) => (
                <div key={r.productId} data-testid="cmp-row" data-flag={r.flag} className={`grid grid-cols-[1fr_auto_auto_auto] gap-x-3 px-4 py-2.5 items-center text-sm ${r.flag === 'alert' ? 'bg-amber-50' : ''}`}>
                  <span className="font-semibold min-w-0 truncate">{r.name}<span className="block text-xs font-normal text-slate-400">{r.sectorName}</span></span>
                  <span className="text-right tabular-nums">{r.a != null ? fmt(r.a, dec(r)) : '—'}</span>
                  <span className="text-right tabular-nums">{r.b != null ? fmt(r.b, dec(r)) : '—'}</span>
                  <span className={`text-right tabular-nums font-bold ${r.flag === 'alert' ? 'text-amber-700' : 'text-slate-700'}`} data-testid="cmp-diff">
                    {r.flag === 'new' ? <Chip tone="blue">novo</Chip> : r.flag === 'removed' ? <Chip>só antes</Chip> : r.flag === 'unit_mismatch' ? <Chip>unidade mudou</Chip> : <>{fmtSigned(r.diff!, dec(r))} <span className="font-normal text-xs text-slate-500">{r.unit}</span></>}
                    {r.flag === 'alert' && r.pct != null && <span className="block text-[11px] font-semibold">{r.pct.toFixed(0)}%</span>}
                  </span>
                </div>
              ))}
              {shown.length === 0 && <p className="p-6 text-center text-slate-500 text-sm">Nada para mostrar.</p>}
            </div>
          </Card>
          <p className="text-xs text-slate-500 flex gap-2"><ClipboardList size={14} className="shrink-0 mt-0.5" /> Diferença = atual − anterior. O aplicativo mostra apenas a variação do estoque contado; ele não indica a causa (consumo, venda, perda, reposição…). O limite de alerta pode ser ajustado em Mais › Configurações ou por produto.</p>
        </>
      ) : <Card className="p-6 text-center text-slate-500">Escolha duas contagens para comparar.</Card>}
    </Page>
  )
}
