import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronRight, PlayCircle, Trash2 } from 'lucide-react'
import { discardDraft } from '../db/repo'
import { useSchedule, useSessions, useSettings, useStartCount } from '../hooks'
import { Button, Card, Chip, Empty, Field, Page, Progress, Sheet, inputCls, useUi } from '../components/ui'
import { fmtDate, fmtShort } from '../lib/dates'
import { ClipboardCheck } from 'lucide-react'
import { dayNum } from '../lib/dates'

export default function CountStart() {
  const sch = useSchedule()
  const sessions = useSessions()
  const settings = useSettings()
  const start = useStartCount()
  const nav = useNavigate()
  const { confirm, toast } = useUi()
  const [sel, setSel] = useState<string[]>([])
  const [multi, setMulti] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [resp, setResp] = useState('')
  const [onlyDue, setOnlyDue] = useState(false)
  const drafts = sessions.filter((s) => s.status === 'draft').sort((a, b) => b.updatedAt - a.updatedAt)
  const today = dayNum(Date.now())
  // rascunho de um único setor (para mostrar "Continuar" no próprio card)
  const singleDrafts = new Map(drafts.filter((d) => !d.revisionOf && d.sectorIds.length === 1).map((d) => [d.sectorIds[0], d]))

  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const open = () => { setResp(settings.responsible); setSheet(true) }
  const go = async () => {
    const ids = sch.bySector.filter((s) => sel.includes(s.sector.id)).map((s) => s.sector.id)
    const onlyIds = onlyDue ? sch.bySector.filter((s) => sel.includes(s.sector.id)).flatMap((s) => s.needs.map((p) => p.id)) : undefined
    if (onlyDue && !onlyIds!.length) return toast('Nenhum produto pendente nos setores escolhidos.', 'err')
    setSheet(false)
    await start(ids, { onlyIds, responsible: resp.trim() })
  }

  return (
    <Page title="Contar estoque">
      {drafts.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">Em andamento</h2>
          {drafts.map((d) => {
            const n = Object.values(d.entries).filter((e) => e.done).length
            return (
              <Card key={d.id} className="p-3 flex items-center gap-3 border-brand-200 bg-brand-50/60">
                <button className="flex-1 flex items-center gap-3 text-left min-w-0" onClick={() => nav(`/contagem/${d.id}`)} data-testid="resume-draft">
                  <PlayCircle className="text-brand-600 shrink-0" size={30} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold truncate">{d.revisionOf ? 'Revisão · ' : ''}{d.sectorNames.join(', ')}</p>
                    <p className="text-sm text-slate-600">{n} de {d.productIds.length} contados · iniciada {fmtDate(d.startedAt)}</p>
                    <div className="mt-1.5"><Progress value={(n / Math.max(1, d.productIds.length)) * 100} /></div>
                  </div>
                </button>
                <button aria-label="Descartar rascunho" className="h-11 w-11 grid place-items-center rounded-full text-red-600 active:bg-red-50" onClick={async () => {
                  if (await confirm({ title: 'Descartar este rascunho?', message: `Os ${n} produtos já preenchidos serão apagados. Esta ação não pode ser desfeita.`, confirmLabel: 'Descartar', danger: true })) { await discardDraft(d.id); toast('Rascunho descartado') }
                }}><Trash2 size={19} /></button>
              </Card>
            )
          })}
        </section>
      )}

      <section className="space-y-2.5">
        <div className="flex items-center">
          <h2 className="font-bold flex-1">{multi ? 'Marque os setores' : 'Toque no setor para contar'}</h2>
          <button className="text-brand-600 font-semibold text-sm h-11 px-2" data-testid="multi-toggle" onClick={() => { setMulti(!multi); setSel([]) }}>
            {multi ? 'Cancelar' : 'Contar vários setores'}
          </button>
        </div>
        {sch.bySector.length === 0 && <Empty icon={<ClipboardCheck size={30} />} title="Nenhum setor cadastrado" text="Importe um PDF ou crie um setor." action={<Button onClick={() => nav('/importar')}>Importar PDF</Button>} />}
        {sch.bySector.map((s) => {
          const on = sel.includes(s.sector.id)
          const needs = s.late + s.pending
          const d = s.nextDay != null ? s.nextDay - today : null
          const draft = singleDrafts.get(s.sector.id)
          const dn = draft ? Object.values(draft.entries).filter((e) => e.done).length : 0
          return (
            <Card key={s.sector.id} onClick={() => (multi ? toggle(s.sector.id) : start([s.sector.id]))} className={`p-4 flex items-center gap-3 min-h-[76px] ${on ? 'ring-2 ring-brand-500' : ''}`} data-testid={`sector-${s.sector.name}`} role="button" tabIndex={0} aria-label={multi ? `Marcar ${s.sector.name}` : `Contar ${s.sector.name}`} onKeyDown={(e) => e.key === 'Enter' && (multi ? toggle(s.sector.id) : start([s.sector.id]))}>
              {multi && (
                <span aria-hidden className={`h-7 w-7 rounded-lg border-2 grid place-items-center shrink-0 ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300'}`} data-testid={`sel-${s.sector.name}`}>{on && <Check size={18} strokeWidth={3} />}</span>
              )}
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate text-[17px]">{s.sector.name}</p>
                <p className="text-sm text-slate-600">{s.products.length} produtos · {s.sector.freqDays ? `a cada ${s.sector.freqDays} dia${s.sector.freqDays > 1 ? 's' : ''}` : 'sem frequência'}</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {draft && <Chip tone="blue">Em andamento · {dn}/{draft.productIds.length}</Chip>}
                  {s.late > 0 && <Chip tone="red">{s.late} atrasado{s.late > 1 ? 's' : ''}</Chip>}
                  {s.pending > 0 && <Chip tone="amber">{s.pending} pendente{s.pending > 1 ? 's' : ''}</Chip>}
                  {needs === 0 && s.nextTs && <Chip tone="green">Em dia · próxima {d === 1 ? 'amanhã' : fmtShort(s.nextTs)}</Chip>}
                  {needs === 0 && !s.nextTs && <Chip>Sem frequência</Chip>}
                </div>
              </div>
              {!multi && <span className="text-brand-600 font-bold text-sm flex items-center gap-0.5 shrink-0">{draft ? 'Continuar' : 'Contar'}<ChevronRight size={18} /></span>}
            </Card>
          )
        })}
      </section>

      {multi && sel.length > 0 && (
        <div className="fixed bottom-20 inset-x-0 z-20 px-4 safe-b"><div className="max-w-xl mx-auto"><Button full size="lg" onClick={open} data-testid="start-selected" className="shadow-lg">Contar {sel.length} setor{sel.length > 1 ? 'es' : ''}</Button></div></div>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Iniciar contagem" footer={<Button full size="lg" onClick={go} data-testid="start-confirm">Começar</Button>}>
        <Field label="Responsável pela contagem">
          <input className={inputCls} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Seu nome" data-testid="responsible" />
        </Field>
        <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-blue-600" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />
          <span><b className="block">Somente pendentes e atrasados</b><span className="text-sm text-slate-500">Ignora produtos que ainda estão em dia.</span></span>
        </label>
        <p className="text-sm text-slate-500">Você não precisa terminar tudo de uma vez: o que for preenchido fica salvo como rascunho.</p>
      </Sheet>
    </Page>
  )
}
