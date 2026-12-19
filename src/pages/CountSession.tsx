import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertCircle, Check, CheckCircle2, ChevronDown, MessageSquare, Search, Star } from 'lucide-react'
import { db } from '../db/db'
import { finishSession, markDone, patchProducts, saveEntry, saveSettings } from '../db/repo'
import { useLastMap, useProducts, useSettings } from '../hooks'
import { Button, Card, Chip, Page, Progress, Sheet, Field, inputCls, cx, useUi } from '../components/ui'
import { calculate, cfgOf } from '../lib/calc'
import { fmt, isBlank } from '../lib/num'
import { fmtDate, fmtShort } from '../lib/dates'
import type { Entry, Product, Session } from '../lib/types'

interface FieldDef { key: string; label: string; suffix: string; int?: boolean; readOnly?: boolean }

function fieldsFor(e: Entry, raw: Record<string, string>): FieldDef[] {
  const w = e.inputUnit
  switch (e.method) {
    case 'unit': return [{ key: 'qty', label: 'Quantidade', suffix: e.unit, int: e.decimals === 0 }]
    case 'weight': return [{ key: 'gross', label: 'Peso', suffix: w }]
    case 'weight_tare':
      if (e.tareMode === 'container') return [{ key: 'gross', label: 'Peso bruto (balança)', suffix: w }, { key: 'tare', label: 'Tara de cada recipiente', suffix: w }, { key: 'containers', label: 'Quantidade de recipientes', suffix: 'un', int: true }]
      if (e.tareMode === 'fixed') return [{ key: 'gross', label: 'Peso bruto (balança)', suffix: w }, { key: 'tare', label: 'Tara (cadastrada)', suffix: w, readOnly: !!raw.tare }]
      return [{ key: 'gross', label: 'Peso bruto (balança)', suffix: w }, { key: 'tare', label: 'Tara', suffix: w }]
    case 'unit_weight': return [{ key: 'qty', label: 'Unidades', suffix: 'un', int: e.decimals >= 0 }, { key: 'unitWeight', label: 'Peso de cada unidade', suffix: w }]
    case 'combined': return [{ key: 'packs', label: 'Embalagens fechadas', suffix: 'un', int: true }, { key: 'packSize', label: 'Peso de cada embalagem fechada', suffix: w }, { key: 'open', label: 'Peso da embalagem aberta', suffix: w }]
  }
}

function EntryCard(props: { entry: Entry; product?: Product; sessionId: string; active: boolean; revision: boolean; refText?: string; onOpen: () => void; onSaved: () => void; onPrev: () => void; onSkip: () => void; canPrev: boolean }) {
  const { entry, product, sessionId, active, revision, refText, onOpen, onSaved, onPrev, onSkip, canPrev } = props
  const { toast } = useUi()
  const [raw, setRaw] = useState<Record<string, string>>(entry.raw)
  const [note, setNote] = useState(entry.note ?? '')
  const [showNote, setShowNote] = useState(!!entry.note)
  const box = useRef<HTMLDivElement>(null)
  const calc = useMemo(() => calculate(cfgOf(entry), raw), [entry, raw])
  const fields = fieldsFor(entry, raw)
  const touched = !calc.empty

  useEffect(() => { if (active) setTimeout(() => box.current?.querySelector<HTMLInputElement>('input:not([readonly])')?.focus({ preventScroll: true }), 60) }, [active])

  const change = (key: string, v: string) => {
    const nr = { ...raw, [key]: v }
    setRaw(nr)
    void saveEntry(sessionId, { ...entry, raw: nr, note: note || undefined })
  }
  const changeNote = (v: string) => { setNote(v); void saveEntry(sessionId, { ...entry, raw, note: v || undefined }) }
  const save = async () => {
    const out = await markDone(sessionId, { ...entry, raw, note: note || undefined }, revision)
    if (!out) return toast(calc.message ?? 'Confira os valores digitados.', 'err')
    onSaved()
  }
  // "Está zerado": grava ZERO explícito (diferente de campo vazio = ainda não contado) e já avança.
  const zero = async () => {
    const z: Record<string, string> = { ...raw }
    if (entry.method === 'unit' || entry.method === 'unit_weight') z.qty = '0'
    else if (entry.method === 'weight') z.gross = '0'
    else if (entry.method === 'combined') { z.packs = '0'; z.open = '0' }
    else {
      // peso com tara: bruto = tara  =>  líquido 0
      if (entry.tareMode === 'container') { z.containers = z.containers || '1'; z.gross = '0'; z.tare = '0' }
      else if (entry.tareMode === 'fixed' && z.tare) z.gross = z.tare
      else { z.gross = '0'; z.tare = '0' }
    }
    setRaw(z)
    const out = await markDone(sessionId, { ...entry, raw: z, note: note || undefined }, revision)
    if (!out) return toast('Não foi possível registrar zero. Confira o cadastro do produto.', 'err')
    toast(`${entry.productName}: zero registrado`)
    onSaved()
  }
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const inputs = [...(box.current?.querySelectorAll<HTMLInputElement>('input:not([readonly])') ?? [])]
    const idx = inputs.indexOf(e.currentTarget as HTMLInputElement)
    if (idx >= 0 && idx < inputs.length - 1 && !calc.ok) inputs[idx + 1].focus()
    else if (calc.ok) void save()
    void i
  }

  const resText = calc.ok ? `${fmt(calc.result, entry.decimals)} ${entry.unit}` : null
  const status = entry.done ? 'done' : calc.ok ? 'unsaved' : touched ? 'partial' : 'todo'

  return (
    <Card id={`card-${entry.productId}`} className={cx('scroll-mt-56 overflow-hidden transition', active && 'ring-2 ring-brand-500', entry.done && !active && 'bg-emerald-50/50 border-emerald-100')} data-testid={`card-${entry.productName}`} data-done={entry.done}>
      <div className="flex items-center gap-3 px-3 py-3 min-h-[60px]" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <span className={cx('h-8 w-8 rounded-full grid place-items-center shrink-0', status === 'done' ? 'bg-emerald-500 text-white' : status === 'todo' ? 'border-2 border-slate-300' : 'bg-amber-100 text-amber-700')}>
          {status === 'done' ? <Check size={18} strokeWidth={3} /> : status === 'todo' ? null : <AlertCircle size={18} />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-semibold leading-tight">{entry.productName}</p>
          {!active && (
            <p className="text-sm text-slate-500 truncate">
              {entry.done ? <span className="text-emerald-700 font-semibold">{resText}</span> : status === 'unsaved' ? <span className="text-amber-700">Falta salvar · {resText}</span> : status === 'partial' ? <span className="text-amber-700">Incompleto</span> : refText ?? 'Não contado'}
            </p>
          )}
        </div>
        {product && (
          <button aria-label={product.favorite ? 'Remover dos favoritos' : 'Favoritar'} className="h-11 w-11 grid place-items-center rounded-full active:bg-slate-100" onClick={(e) => { e.stopPropagation(); void patchProducts([product.id], { favorite: !product.favorite }) }}>
            <Star size={20} className={product.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
          </button>
        )}
        {!active && <ChevronDown size={18} className="text-slate-400" />}
      </div>

      {active && (
        <div ref={box} className="px-3 pb-3 space-y-3 anim-in">
          {refText && <p className="text-sm text-slate-500 bg-slate-50 rounded-lg px-3 py-2">{refText} <span className="text-slate-500">(só referência — digite o valor atual)</span></p>}
          <div className="space-y-2.5">
            {fields.map((f, i) => (
              <label key={f.key} className="block">
                <span className="text-sm font-semibold text-slate-600">{f.label}</span>
                <div className={cx('mt-1 flex items-center rounded-xl border bg-white overflow-hidden', (calc.errors[f.key] && !isBlank(raw[f.key])) || (calc.errors[f.key] && calc.message) ? 'border-red-400' : 'border-slate-300 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100', f.readOnly && 'bg-slate-50')}>
                  <input
                    aria-label={f.label}
                    data-field={f.key}
                    className="flex-1 min-w-0 h-14 px-4 text-2xl font-semibold tabular-nums outline-none bg-transparent"
                    inputMode={f.int ? 'numeric' : 'decimal'}
                    enterKeyHint={calc.ok ? 'done' : 'next'}
                    autoComplete="off"
                    placeholder="digite"
                    readOnly={f.readOnly}
                    value={raw[f.key] ?? ''}
                    onChange={(e) => change(f.key, e.target.value)}
                    onKeyDown={(e) => onKey(e, i)}
                  />
                  <span className="pr-4 text-slate-500 font-semibold">{f.suffix}</span>
                </div>
                {calc.errors[f.key] && !isBlank(raw[f.key]) && <span className="text-sm text-red-600">{calc.errors[f.key]}</span>}
              </label>
            ))}
          </div>

          <div className={cx('rounded-xl px-4 py-3', calc.ok ? 'bg-brand-50' : 'bg-slate-50')} aria-live="polite" data-testid="result">
            {calc.ok ? (
              <>
                <p className="text-sm text-slate-500">{entry.method === 'weight_tare' ? 'Peso líquido' : 'Total'}</p>
                <p className="text-3xl font-extrabold text-brand-700 tabular-nums" data-testid="result-value">{resText}</p>
                {['weight_tare', 'unit_weight', 'combined'].includes(entry.method) && <p className="text-sm text-slate-500 mt-0.5">{calc.detail}</p>}
              </>
            ) : (
              <p className={cx('text-sm', calc.message ? 'text-red-600 font-semibold' : 'text-slate-500')}>{calc.message ?? 'Preencha os campos para ver o resultado.'}</p>
            )}
          </div>

          {showNote ? (
            <textarea aria-label="Observação" className="w-full rounded-xl border border-slate-300 p-3 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100" rows={2} placeholder="Observação (opcional)" value={note} onChange={(e) => changeNote(e.target.value)} />
          ) : (
            <button className="text-sm font-semibold text-brand-600 inline-flex items-center gap-1.5" onClick={() => setShowNote(true)}><MessageSquare size={16} /> Adicionar observação</button>
          )}

          <Button full size="lg" disabled={!calc.ok} onClick={save} data-testid="save-entry">
            <Check size={22} /> {entry.done ? 'Atualizar e próximo' : 'Salvar e próximo'}
          </Button>
          {!calc.ok && <p className="text-xs text-slate-500 text-center -mt-1">Campo vazio = ainda não contado. Sem estoque? Toque em “Está zerado”.</p>}
          <div className="grid grid-cols-3 gap-2">
            <Button variant="outline" size="sm" className="!h-11" disabled={!canPrev} onClick={onPrev} data-testid="prev-entry">‹ Anterior</Button>
            <Button variant="outline" size="sm" className="!h-11" onClick={zero} data-testid="zero-entry">Está zerado</Button>
            <Button variant="outline" size="sm" className="!h-11" onClick={onSkip} data-testid="skip-entry">Pular ›</Button>
          </div>
        </div>
      )}
    </Card>
  )
}

export default function CountSession() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useUi()
  const settings = useSettings()
  const products = useProducts()
  const last = useLastMap()
  const sess = useLiveQuery(async () => (await db.sessions.get(id!)) ?? null, [id])
  const refSess = useLiveQuery(async () => (sess?.referenceId ? (await db.sessions.get(sess.referenceId)) ?? null : null), [sess?.referenceId])
  const [active, setActive] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'todo' | 'done' | 'fav'>('all')
  const [q, setQ] = useState('')
  const [finishing, setFinishing] = useState(false)
  const [resp, setResp] = useState('')
  const [notes, setNotes] = useState('')
  const init = useRef(false)

  const pmap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  useEffect(() => {
    if (sess && !init.current) {
      init.current = true
      setResp(sess.responsible || settings.responsible)
      setActive(sess.productIds.find((p) => !sess.entries[p]?.done) ?? null)
    }
  }, [sess, settings.responsible])
  useEffect(() => { if (sess && !resp) setResp(sess.responsible || settings.responsible) }, [settings.responsible]) // eslint-disable-line

  useEffect(() => {
    if (active) setTimeout(() => document.getElementById(`card-${active}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80)
  }, [active])

  if (sess === undefined) return <Page title="Contagem"><div className="h-40" /></Page>
  if (sess === null) return <Page title="Contagem" back={() => nav('/contar')}><Card className="p-6 text-center">Contagem não encontrada.</Card></Page>
  if (sess.status === 'finished') { nav(`/historico/${sess.id}`, { replace: true }); return null }

  const s: Session = sess
  const total = s.productIds.length
  const done = s.productIds.filter((p) => s.entries[p]?.done).length
  const pct = (done / Math.max(1, total)) * 100
  const isRev = !!s.revisionOf
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

  const visible = s.productIds.filter((pid) => {
    const e = s.entries[pid]
    if (!e) return false
    if (filter === 'todo' && e.done) return false
    if (filter === 'done' && !e.done) return false
    if (filter === 'fav' && !pmap.get(pid)?.favorite) return false
    if (q && !norm(e.productName).includes(norm(q))) return false
    return true
  })

  const refFor = (pid: string): string | undefined => {
    if (isRev) return undefined
    const e = (s.referenceId ? refSess?.entries[pid] : undefined) ?? last?.get(pid)?.entry
    const at = s.referenceId && refSess?.entries[pid] ? refSess.finishedAt : last?.get(pid)?.at
    if (!e?.done || !at) return undefined
    return `${s.referenceId && refSess ? 'Referência' : 'Anterior'}: ${fmt(e.result, e.decimals)} ${e.unit} · ${fmtShort(at)}`
  }

  const goPrev = (from: string) => {
    const i = s.productIds.indexOf(from)
    if (i > 0) setActive(s.productIds[i - 1])
  }
  const goNext = (from: string, skip = false) => {
    const order = s.productIds
    const start = order.indexOf(from)
    const rest = [...order.slice(start + 1), ...order.slice(0, start)]
    // Pular: vai ao próximo item pendente sem apagar nada; o item pulado continua pendente.
    const nxt = rest.find((p) => !s.entries[p]?.done && visible.includes(p)) ?? rest.find((p) => !s.entries[p]?.done)
    void skip
    if (nxt) setActive(nxt)
    else { setActive(null); toast('Tudo contado! Toque em Finalizar.') }
  }

  const finish = async () => {
    try {
      const fin = await finishSession(s.id, { responsible: resp.trim(), notes: notes.trim() || undefined })
      if (resp.trim()) await saveSettings({ responsible: resp.trim() }) // lembra o nome para a próxima contagem
      toast(isRev ? 'Revisão registrada' : 'Contagem finalizada e salva')
      nav(`/historico/${fin.id}`, { replace: true })
    } catch (e: any) { toast(e.message, 'err') }
  }

  const sectorGroups: { name: string; ids: string[] }[] = []
  for (const pid of visible) {
    const n = s.entries[pid].sectorName
    const g = sectorGroups.find((x) => x.name === n)
    if (g) g.ids.push(pid)
    else sectorGroups.push({ name: n, ids: [pid] })
  }

  const jump = (name: string) => document.getElementById(`sec-${name}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  const chips: [typeof filter, string][] = [['all', 'Todos'], ['todo', `Pendentes (${total - done})`], ['done', `Contados (${done})`], ['fav', '★ Favoritos']]

  return (
    <Page
      title={s.sectorNames.length > 1 ? `${s.sectorNames.length} setores` : s.sectorNames[0]}
      back={() => nav('/contar')}
      right={<Chip tone={isRev ? 'amber' : 'blue'}>{isRev ? `Revisão ${s.revisionNo}` : fmtDate(s.startedAt)}</Chip>}
      sub={
        <div className="px-4 pb-3 space-y-2.5">
          <div>
            <div className="flex justify-between text-sm mb-1.5">
              <span className="font-bold" data-testid="progress-text">{done} de {total} contados</span>
              <span className="text-slate-500">restam {total - done} · <b data-testid="progress-pct">{Math.round(pct)}%</b></span>
            </div>
            <Progress value={pct} tone={done === total ? 'green' : 'blue'} />
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5">
            {chips.map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={cx('h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap border', filter === k ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200')}>{l}</button>
            ))}
            {s.sectorNames.length > 1 && s.sectorNames.map((n) => (
              <button key={n} onClick={() => jump(n)} className="h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap border border-brand-200 bg-brand-50 text-brand-700">↓ {n}</button>
            ))}
          </div>
          <div className="relative">
            <Search size={18} className="absolute left-3 top-3 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto neste setor" aria-label="Buscar produto" className="w-full h-10 rounded-xl bg-slate-100 pl-10 pr-3 text-[15px] outline-none focus:ring-2 focus:ring-brand-200" />
          </div>
        </div>
      }
    >
      {isRev && (
        <Card className="p-3 bg-amber-50 border-amber-200 text-sm text-amber-900">
          <b>Corrigindo contagem de {fmtDate(s.startedAt)}.</b> O registro original continua preservado. Motivo: {s.revisionReason || '—'}
        </Card>
      )}
      {visible.length === 0 && <p className="text-center text-slate-500 py-10">Nenhum produto neste filtro.</p>}
      {sectorGroups.map((g) => (
        <section key={g.name} className="space-y-2.5">
          {s.sectorNames.length > 1 && <h3 id={`sec-${g.name}`} className="scroll-mt-56 text-xs font-bold uppercase tracking-wide text-brand-700 pt-2">{g.name}</h3>}
          {g.ids.map((pid) => (
            <EntryCard
              key={pid}
              entry={s.entries[pid]}
              product={pmap.get(pid)}
              sessionId={s.id}
              active={active === pid}
              revision={isRev}
              refText={refFor(pid)}
              onOpen={() => setActive(active === pid ? null : pid)}
              onSaved={() => goNext(pid)}
              onSkip={() => goNext(pid, true)}
              onPrev={() => goPrev(pid)}
              canPrev={s.productIds.indexOf(pid) > 0}
            />
          ))}
        </section>
      ))}

      <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3 safe-b">
        <div className="max-w-xl mx-auto flex gap-3 items-center">
          <div className="text-sm leading-tight text-slate-500 flex items-center gap-1.5"><CheckCircle2 size={16} className="text-emerald-500" /> Salvo<br />automático</div>
          <Button full size="lg" disabled={done === 0} onClick={() => setFinishing(true)} data-testid="finish-btn">{isRev ? 'Concluir revisão' : 'Finalizar contagem'}</Button>
        </div>
      </div>

      <Sheet open={finishing} onClose={() => setFinishing(false)} title={isRev ? 'Concluir revisão' : 'Finalizar contagem'} footer={<Button full size="lg" onClick={finish} data-testid="finish-confirm">{isRev ? 'Salvar revisão' : 'Finalizar e salvar'}</Button>}>
        <div className="rounded-xl bg-slate-50 p-3 text-[15px]">
          <b>{done} de {total}</b> produtos contados em {s.sectorNames.join(', ')}.
          {done < total && <p className="text-amber-700 mt-1">Os {total - done} não contados ficam fora desta contagem e continuam pendentes. Você pode contá-los depois em outra sessão.</p>}
        </div>
        <Field label="Responsável"><input className={inputCls} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Seu nome" data-testid="finish-resp" /></Field>
        <Field label="Observações da contagem (opcional)"><textarea className={cx(inputCls, 'h-24 py-3')} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </Sheet>
    </Page>
  )
}
