import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, FileUp, Loader2, Plus, Trash2 } from 'lucide-react'
import * as pdfjs from 'pdfjs-dist'
import '../components/PdfActions' // configura o worker do pdf.js
import { commitImport } from '../db/repo'
import { useProducts, useSectors } from '../hooks'
import { Button, Card, Chip, Page, cx, inputCls, useUi } from '../components/ui'
import { parsePdfDocument, type ParsedPdf } from '../pdf/parse'
import { buildPlan, classify, planCounts, type PlanItem, type PlanSector } from '../pdf/plan'
import { normName, uid } from '../lib/ids'

const statusInfo: Record<PlanItem['status'], { tone: 'green' | 'amber' | 'gray' | 'red'; text: string }> = {
  new: { tone: 'green', text: 'Novo' },
  duplicate: { tone: 'gray', text: 'Já cadastrado' },
  similar: { tone: 'amber', text: 'Nome parecido' },
  dup_in_file: { tone: 'gray', text: 'Repetido no arquivo' },
}

function mergeParsed(list: ParsedPdf[]): ParsedPdf {
  const sectors: ParsedPdf['sectors'] = []
  for (const r of list) for (const s of r.sectors) {
    const hit = sectors.find((x) => normName(x.name) === normName(s.name))
    if (hit) hit.products.push(...s.products)
    else sectors.push({ name: s.name, products: [...s.products] })
  }
  return { sectors, dateColumns: list.find((r) => r.dateColumns.count)?.dateColumns ?? list[0].dateColumns, warnings: list.flatMap((r) => r.warnings), pages: list.reduce((n, r) => n + r.pages, 0) }
}

export default function ImportPage() {
  const nav = useNavigate()
  const { toast } = useUi()
  const sectors = useSectors()
  const products = useProducts()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [parsed, setParsed] = useState<ParsedPdf | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [plan, setPlan] = useState<PlanSector[]>([])
  const [result, setResult] = useState<{ sectorsAdded: number; productsAdded: number; skipped: number } | null>(null)
  const ex = { sectors, products }

  const onFiles = async (fl: FileList | null) => {
    if (!fl || !fl.length) return
    setBusy(true)
    try {
      const out: ParsedPdf[] = []
      for (const f of Array.from(fl)) {
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise
        out.push(await parsePdfDocument(doc, pdfjs.OPS))
      }
      const m = mergeParsed(out)
      setParsed(m)
      setFiles(Array.from(fl).map((f) => f.name))
      setPlan(buildPlan(m, ex))
    } catch (e: any) {
      console.error(e)
      toast('Não foi possível ler este PDF: ' + (e?.message ?? 'arquivo inválido'), 'err')
    } finally { setBusy(false); if (input.current) input.current.value = '' }
  }

  const update = (next: PlanSector[]) => setPlan(classify(next, ex).map((s, i) => ({ ...s, items: s.items.map((it, j) => ({ ...it, include: next[i].items[j].include })) })))
  const setItem = (si: number, ii: number, patch: Partial<PlanItem>, resetInclude = false) =>
    update(plan.map((s, i) => (i !== si ? s : { ...s, items: s.items.map((it, j) => (j !== ii ? it : { ...it, ...patch })) })).map((s, i) => {
      if (i !== si || !resetInclude) return s
      const c = classify([s], ex)[0]
      return { ...s, items: s.items.map((it, j) => ({ ...it, include: j === plan[si].items.findIndex((x) => x.key === it.key) && patch.name !== undefined && it.key === plan[si].items[ii].key ? c.items[j].status === 'new' : it.include })) }
    }))

  const counts = planCounts(plan)
  const commit = async () => {
    try { setResult(await commitImport(plan)) } catch (e: any) { toast('Falha ao importar: ' + e.message, 'err') }
  }

  if (result) {
    return (
      <Page title="Importação concluída">
        <Card className="p-6 text-center space-y-3">
          <CheckCircle2 size={48} className="mx-auto text-emerald-500" />
          <p className="text-xl font-bold" data-testid="import-result">{result.productsAdded} produtos cadastrados</p>
          <p className="text-slate-600">{result.sectorsAdded} setor(es) novo(s) · {result.skipped} item(ns) ignorado(s). Nada existente foi alterado.</p>
          <p className="text-sm text-amber-700 bg-amber-50 rounded-lg p-2.5">Os métodos de contagem foram <b>sugeridos</b>. Revise em Produtos › “Para revisar”.</p>
          <Button full size="lg" onClick={() => nav('/produtos?revisar=1')}>Revisar produtos</Button>
          <Button full variant="ghost" onClick={() => nav('/')}>Ir para o início</Button>
        </Card>
      </Page>
    )
  }

  if (!parsed) {
    return (
      <Page title="Importar PDF" back={() => nav(-1)}>
        <Card className="p-6 text-center space-y-4">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center">{busy ? <Loader2 className="animate-spin" size={30} /> : <FileUp size={30} />}</div>
          <p className="font-bold text-lg">Escolha as planilhas de estoque em PDF</p>
          <p className="text-slate-500 text-[15px]">O aplicativo lê setores e produtos, mostra uma prévia e <b>só cadastra depois que você confirmar</b>. Produtos que já existem nunca são apagados nem sobrescritos.</p>
          <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => onFiles(e.target.files)} data-testid="pdf-input" />
          <Button full size="lg" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Lendo…' : 'Selecionar PDF'}</Button>
        </Card>
      </Page>
    )
  }

  return (
    <Page title="Prévia da importação" back={() => { setParsed(null); setPlan([]) }}>
      <Card className="p-4 space-y-2">
        <p className="text-sm text-slate-500 truncate">{files.join(' · ')}</p>
        <p className="font-bold">{parsed.sectors.length} setor(es) · {parsed.sectors.reduce((n, s) => n + s.products.length, 0)} itens lidos</p>
        {parsed.dateColumns.count != null && <p className="text-sm text-slate-600">Colunas de data encontradas: <b>{parsed.dateColumns.count}</b>{parsed.dateColumns.labels.length ? ` (${parsed.dateColumns.labels.join(', ')})` : ' (em branco)'}. Elas <b>não</b> definem a frequência: configure em cada setor/produto.</p>}
        {parsed.warnings.map((w, i) => <p key={i} className="text-sm text-amber-700 bg-amber-50 rounded-lg p-2 flex gap-2"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{w}</p>)}
      </Card>

      {plan.map((s, si) => (
        <Card key={s.key} className={cx('overflow-hidden', !s.include && 'opacity-60')} data-testid="plan-sector">
          <div className="flex items-center gap-2 p-3 bg-slate-50">
            <input type="checkbox" aria-label="Importar setor" className="h-5 w-5 accent-blue-600" checked={s.include} onChange={(e) => update(plan.map((x, i) => (i === si ? { ...x, include: e.target.checked } : x)))} />
            <input className="flex-1 min-w-0 h-10 rounded-lg border border-slate-200 px-2.5 font-bold bg-white" value={s.name} aria-label="Nome do setor" onChange={(e) => update(plan.map((x, i) => (i === si ? { ...x, name: e.target.value } : x)))} />
            {s.existingId ? <Chip tone="blue">Setor existente</Chip> : <Chip tone="green">Novo setor</Chip>}
          </div>
          <div className="divide-y divide-slate-100">
            {s.items.map((it, ii) => (
              <div key={it.key} className="flex items-center gap-2 px-3 py-2" data-testid="plan-item" data-status={it.status}>
                <input type="checkbox" aria-label={`Importar ${it.name}`} className="h-5 w-5 accent-blue-600 shrink-0" checked={it.include} onChange={(e) => update(plan.map((x, i) => (i !== si ? x : { ...x, items: x.items.map((y, j) => (j === ii ? { ...y, include: e.target.checked } : y)) })))} />
                <div className="flex-1 min-w-0">
                  <input className="w-full h-9 rounded-md border border-transparent focus:border-brand-300 hover:border-slate-200 px-1.5 text-[15px] font-medium" value={it.name} aria-label="Nome do produto" onChange={(e) => {
                    const name = e.target.value
                    const next = plan.map((x, i) => (i !== si ? x : { ...x, items: x.items.map((y, j) => (j === ii ? { ...y, name } : y)) }))
                    const c = classify(next, ex)
                    setPlan(c.map((x, i) => (i !== si ? x : { ...x, items: x.items.map((y, j) => (j === ii ? { ...y, include: y.status === 'new' } : y)) })))
                  }} />
                  {it.status !== 'new' && <p className="text-xs text-slate-500 px-1.5"><Chip tone={statusInfo[it.status].tone} className="mr-1.5">{statusInfo[it.status].text}</Chip>{it.match && it.status !== 'dup_in_file' && <>≈ “{it.match}”</>}</p>}
                </div>
                <button aria-label={`Remover ${it.name}`} className="h-11 w-11 grid place-items-center rounded-full text-slate-500 active:bg-red-50 active:text-red-600" onClick={() => update(plan.map((x, i) => (i !== si ? x : { ...x, items: x.items.filter((_, j) => j !== ii) })))}><Trash2 size={17} /></button>
              </div>
            ))}
            <button className="w-full flex items-center gap-2 px-4 py-3 text-brand-600 font-semibold text-sm" onClick={() => update(plan.map((x, i) => (i !== si ? x : { ...x, items: [...x.items, { key: uid(), name: '', include: true, status: 'new' }] })))}><Plus size={16} /> Adicionar item</button>
          </div>
        </Card>
      ))}
      <Button variant="outline" full onClick={() => update([...plan, { key: uid(), name: 'Novo setor', include: true, items: [] }])}><Plus size={18} /> Adicionar setor</Button>

      <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3 safe-b">
        <div className="max-w-xl mx-auto">
          <p className="text-xs text-slate-500 mb-1.5 text-center">{counts.skipped} item(ns) ignorado(s) · duplicados são ignorados por padrão</p>
          <Button full size="lg" disabled={counts.products === 0} onClick={commit} data-testid="import-confirm">Importar {counts.products} produto{counts.products === 1 ? '' : 's'}</Button>
        </div>
      </div>
    </Page>
  )
}
