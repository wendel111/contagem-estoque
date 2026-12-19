import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Check, ChevronRight, Layers, Plus, Search, Settings2, Star } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { addSector, blankProduct, deleteProduct, deleteSector, moveProduct, moveSector, patchProducts, productHasHistory, saveProduct, updateSector } from '../db/repo'
import { useLastMap, useProducts, useSectors } from '../hooks'
import { Button, Card, Chip, Empty, Field, Page, Sheet, cx, inputCls, useUi } from '../components/ui'
import { Decimal, fromKg, isBlank, parseNum, toKg } from '../lib/num'
import { METHOD_LABEL, type Method, type Product, type TareMode, type WeightUnit } from '../lib/types'
import { fmtDate } from '../lib/dates'
import { Package } from 'lucide-react'

const methodShort: Record<Method, string> = { unit: 'Unidade', weight: 'Peso', weight_tare: 'Peso c/ tara', unit_weight: 'Un. × peso', combined: 'Combinada' }
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function Products() {
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const [sp, setSp] = useSearchParams()
  const products = useProducts()
  const sectors = useSectors()
  const last = useLastMap()
  const [q, setQ] = useState('')
  const [bulk, setBulk] = useState(false)
  const [sel, setSel] = useState<string[]>([])
  const [bulkSheet, setBulkSheet] = useState(false)
  const sector = sp.get('setor') ?? 'all'
  const review = sp.get('revisar') === '1'
  const showInactive = sp.get('inativos') === '1'
  const sname = (id: string) => sectors.find((s) => s.id === id)?.name ?? ''

  const list = useMemo(() => {
    const secOrder = new Map(sectors.map((s) => [s.id, s.order]))
    return products
      .filter((p) => (showInactive ? true : p.active) && (sector === 'all' || p.sectorId === sector) && (!review || !p.reviewed) && (!q || norm(p.name).includes(norm(q)) || norm(sname(p.sectorId)).includes(norm(q))))
      .sort((a, b) => (secOrder.get(a.sectorId) ?? 0) - (secOrder.get(b.sectorId) ?? 0) || a.order - b.order)
  }, [products, sectors, q, sector, review, showInactive])

  const set = (k: string, v?: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }) }
  const canReorder = sector !== 'all' && !q && !review

  return (
    <Page
      title="Produtos"
      right={<>
        <Button variant="ghost" size="sm" onClick={() => { setBulk(!bulk); setSel([]) }} data-testid="bulk-toggle">{bulk ? 'Cancelar' : 'Selecionar'}</Button>
        <button aria-label="Gerenciar setores" className="h-11 w-11 grid place-items-center rounded-full active:bg-slate-100" onClick={() => nav('/setores')}><Layers size={21} /></button>
      </>}
      sub={
        <div className="px-4 pb-3 space-y-2">
          <div className="relative">
            <Search size={18} className="absolute left-3 top-3 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto em todos os setores" aria-label="Buscar produto" data-testid="product-search" className="w-full h-10 rounded-xl bg-slate-100 pl-10 pr-3 text-[15px] outline-none focus:ring-2 focus:ring-brand-200" />
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5">
            {[{ id: 'all', name: 'Todos' }, ...sectors.map((s) => ({ id: s.id, name: s.name }))].map((s) => (
              <button key={s.id} onClick={() => set('setor', s.id === 'all' ? undefined : s.id)} className={cx('h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap border', sector === s.id ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200')}>{s.name}</button>
            ))}
          </div>
        </div>
      }
    >
      <div className="flex gap-2 flex-wrap items-center text-sm">
        <button className={cx('px-4 h-11 rounded-full font-semibold border', review ? 'bg-amber-100 border-amber-300 text-amber-800' : 'border-slate-200 text-slate-600 bg-white')} onClick={() => set('revisar', review ? undefined : '1')}>Para revisar ({products.filter((p) => p.active && !p.reviewed).length})</button>
        <button className={cx('px-4 h-11 rounded-full font-semibold border', showInactive ? 'bg-slate-200 border-slate-300' : 'border-slate-200 text-slate-600 bg-white')} onClick={() => set('inativos', showInactive ? undefined : '1')}>Mostrar inativos</button>
        <span className="ml-auto text-slate-500">{list.length} itens</span>
      </div>

      {review && list.length > 0 && (
        <Card className="p-4 space-y-2 bg-amber-50 border-amber-200">
          <p className="text-sm text-amber-900">Estes {list.length} produtos têm método <b>sugerido</b>. Ajuste os diferentes (use <b>Selecionar</b> para editar vários de uma vez) e confirme o resto aqui.</p>
          <Button full variant="primary" onClick={async () => {
            if (await confirm({ title: `Confirmar ${list.length} produtos?`, message: 'Eles passam a valer como revisados, com o método que está cadastrado hoje.', confirmLabel: 'Confirmar todos' })) { await patchProducts(list.map((p) => p.id), { reviewed: true }); toast('Produtos confirmados'); set('revisar') }
          }} data-testid="review-all">Confirmar os {list.length} como estão</Button>
        </Card>
      )}
      {products.length === 0 && <Empty icon={<Package size={30} />} title="Nenhum produto" text="Importe um PDF ou adicione manualmente." action={<Button onClick={() => nav('/importar')}>Importar PDF</Button>} />}

      <Card className="divide-y divide-slate-100 overflow-hidden">
        {list.map((p, i) => {
          const lc = last?.get(p.id)
          const checked = sel.includes(p.id)
          return (
            <div key={p.id} className={cx('flex items-center gap-2 pl-3 pr-1 py-2.5', !p.active && 'opacity-50')} data-testid="product-row">
              {bulk && (
                <button aria-label={`Selecionar ${p.name}`} aria-pressed={checked} onClick={() => setSel(checked ? sel.filter((x) => x !== p.id) : [...sel, p.id])} className={cx('h-6 w-6 rounded-md border-2 grid place-items-center shrink-0', checked ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300')}>{checked && <Check size={16} strokeWidth={3} />}</button>
              )}
              <button className="flex-1 min-w-0 text-left py-0.5" onClick={() => (bulk ? setSel(checked ? sel.filter((x) => x !== p.id) : [...sel, p.id]) : nav(`/produtos/${p.id}`))}>
                <p className="font-semibold leading-tight truncate">{p.name}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  {sector === 'all' && <span className="text-xs text-slate-500">{sname(p.sectorId)} ·</span>}
                  <Chip tone="blue">{methodShort[p.method]}</Chip>
                  {!p.reviewed && <Chip tone="amber">Revisar</Chip>}
                  {!p.active && <Chip>Inativo</Chip>}
                  {lc && <span className="text-xs text-slate-500">contado {fmtDate(lc.at)}</span>}
                </div>
              </button>
              {!bulk && (
                <>
                  <button aria-label={p.favorite ? 'Remover favorito' : 'Favoritar'} className="h-11 w-11 grid place-items-center" onClick={() => patchProducts([p.id], { favorite: !p.favorite })}><Star size={19} className={p.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} /></button>
                  {canReorder ? (
                    <div className="flex flex-col">
                      <button aria-label="Mover para cima" disabled={i === 0} className="h-[22px] w-11 grid place-items-center text-slate-500 disabled:opacity-20" onClick={() => moveProduct(p.id, -1)}><ArrowUp size={16} /></button>
                      <button aria-label="Mover para baixo" disabled={i === list.length - 1} className="h-[22px] w-11 grid place-items-center text-slate-500 disabled:opacity-20" onClick={() => moveProduct(p.id, 1)}><ArrowDown size={16} /></button>
                    </div>
                  ) : <ChevronRight className="text-slate-300 mr-1" size={18} />}
                </>
              )}
            </div>
          )
        })}
      </Card>
      {!canReorder && sector === 'all' && list.length > 0 && <p className="text-xs text-slate-500 text-center">Selecione um setor para reorganizar a ordem dos produtos.</p>}

      {bulk && sel.length > 0 ? (
        <div className="fixed bottom-20 inset-x-0 z-20 px-4"><div className="max-w-xl mx-auto"><Button full size="lg" className="shadow-lg" onClick={() => setBulkSheet(true)} data-testid="bulk-edit"><Settings2 size={20} /> Editar {sel.length} em lote</Button></div></div>
      ) : (
        <button aria-label="Adicionar produto" data-testid="add-product" onClick={() => nav(`/produtos/novo${sector !== 'all' ? `?setor=${sector}` : ''}`)} className="fixed bottom-24 right-4 z-20 h-14 w-14 rounded-2xl bg-brand-600 text-white shadow-lg grid place-items-center active:scale-95 transition"><Plus size={28} /></button>
      )}
      <BulkSheet open={bulkSheet} onClose={() => setBulkSheet(false)} ids={sel} onDone={() => { setBulkSheet(false); setBulk(false); setSel([]); toast('Produtos atualizados') }} />
    </Page>
  )
}

function BulkSheet({ open, onClose, ids, onDone }: { open: boolean; onClose: () => void; ids: string[]; onDone: () => void }) {
  const sectors = useSectors()
  const [method, setMethod] = useState('')
  const [freq, setFreq] = useState('')
  const [sector, setSector] = useState('')
  const [active, setActive] = useState('')
  const [tare, setTare] = useState<TareMode>('manual')
  const [tareVal, setTareVal] = useState('')
  const apply = async () => {
    const patch: Partial<Product> = { reviewed: true }
    if (method) {
      Object.assign(patch, { method: method as Method, unit: method === 'unit' ? 'un' : 'kg', decimals: method === 'unit' ? 0 : 3 })
      if (method === 'weight_tare') {
        patch.tareMode = tare
        const t = parseNum(tareVal)
        if (tare !== 'manual' && t) { patch.tare = toKg(t, 'g').toFixed(); patch.inputUnit = 'g' }
      }
    }
    if (freq === 'sector') patch.freqDays = null
    else if (freq) patch.freqDays = Number(freq)
    if (sector) patch.sectorId = sector
    if (active) patch.active = active === '1'
    await patchProducts(ids, patch)
    onDone()
  }
  return (
    <Sheet open={open} onClose={onClose} title={`Editar ${ids.length} produtos`} footer={<Button full size="lg" onClick={apply} data-testid="bulk-apply">Aplicar</Button>}>
      <p className="text-sm text-slate-500">Só o que você escolher abaixo será alterado. Os produtos serão marcados como revisados.</p>
      <Field label="Método de contagem">
        <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)} data-testid="bulk-method">
          <option value="">Não alterar</option>
          {(Object.keys(METHOD_LABEL) as Method[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
        </select>
      </Field>
      {method === 'weight_tare' && (
        <Field label="Tara"><select className={inputCls} value={tare} onChange={(e) => setTare(e.target.value as TareMode)}><option value="manual">Informada na contagem</option><option value="fixed">Tara fixa</option><option value="container">Por recipiente × quantidade (ex.: GN)</option></select></Field>
      )}
      {method === 'weight_tare' && tare !== 'manual' && (
        <Field label="Tara em gramas" hint="Ex.: 320 para a cuba GN. Vale para todos os selecionados."><input className={inputCls} inputMode="decimal" value={tareVal} onChange={(e) => setTareVal(e.target.value)} data-testid="bulk-tare" aria-label="Tara em gramas" /></Field>
      )}
      {['unit_weight', 'combined', 'weight_tare'].includes(method) && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">Esse método precisa de pesos cadastrados (peso individual, embalagem ou tara fixa): complete em cada produto.</p>}
      <Field label="Frequência de contagem">
        <select className={inputCls} value={freq} onChange={(e) => setFreq(e.target.value)}>
          <option value="">Não alterar</option><option value="sector">Usar a do setor</option>
          {[1, 2, 3, 5, 7, 10, 14, 15, 30].map((d) => <option key={d} value={d}>A cada {d} dia{d > 1 ? 's' : ''}</option>)}
        </select>
      </Field>
      <Field label="Mover para o setor">
        <select className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Não alterar</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </Field>
      <Field label="Situação"><select className={inputCls} value={active} onChange={(e) => setActive(e.target.value)}><option value="">Não alterar</option><option value="1">Ativo</option><option value="0">Inativo</option></select></Field>
    </Sheet>
  )
}

/* ---------------- formulário ---------------- */
const show = (kg: string | null, u: WeightUnit) => (kg == null ? '' : fromKg(new Decimal(kg), u).toFixed().replace('.', ','))

export function ProductForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { toast, confirm } = useUi()
  const sectors = useSectors()
  const existing = useLiveQuery(async () => (id && id !== 'novo' ? ((await db.products.get(id)) ?? null) : undefined), [id])
  if (id !== 'novo' && existing === undefined) return <Page title="Produto" back={() => nav(-1)}><div className="h-40" /></Page>
  if (id !== 'novo' && existing === null) return <Page title="Produto" back={() => nav(-1)}><Card className="p-6 text-center">Produto não encontrado.</Card></Page>
  if (!sectors.length) return <Page title="Produto" back={() => nav(-1)}><Empty icon={<Layers size={30} />} title="Crie um setor primeiro" action={<Button onClick={() => nav('/setores')}>Ir para setores</Button>} /></Page>
  const initial = existing ?? blankProduct(sp.get('setor') ?? sectors[0].id, 0)
  return <Form key={initial.id} initial={initial} isNew={!existing} />
}

function Form({ initial, isNew }: { initial: Product; isNew: boolean }) {
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const sectors = useSectors()
  const [p, setP] = useState<Product>(initial)
  const u = p.inputUnit
  const [tare, setTare] = useState(show(initial.tare, initial.inputUnit))
  const [uw, setUw] = useState(show(initial.unitWeight, initial.inputUnit))
  const [pack, setPack] = useState(show(initial.packSize, initial.inputUnit))
  const [freqMode, setFreqMode] = useState(initial.freqDays == null ? 'sector' : 'own')
  const [alertOn, setAlertOn] = useState(initial.alertPercent != null)
  const [err, setErr] = useState<Record<string, string>>({})
  const sector = sectors.find((s) => s.id === p.sectorId)
  const up = (patch: Partial<Product>) => setP((x) => ({ ...x, ...patch }))

  const setMethod = (m: Method) => up({ method: m, unit: m === 'unit' ? (p.method === 'unit' ? p.unit : 'un') : 'kg', decimals: m === 'unit' ? 0 : 3 })

  const save = async () => {
    const e: Record<string, string> = {}
    if (!p.name.trim()) e.name = 'Informe o nome do produto'
    const kg = (s: string, key: string, required: boolean, label: string): string | null => {
      if (isBlank(s)) { if (required) e[key] = `Informe ${label}`; return null }
      const n = parseNum(s)
      if (!n) { e[key] = 'Valor inválido (sem negativos)'; return null }
      return toKg(n, u).toFixed()
    }
    const t = p.method === 'weight_tare' && p.tareMode !== 'manual' ? kg(tare, 'tare', p.tareMode === 'fixed', 'a tara') : p.method === 'weight_tare' ? kg(tare, 'tare', false, 'a tara') : null
    const w = p.method === 'unit_weight' ? kg(uw, 'uw', true, 'o peso individual') : null
    const k = p.method === 'combined' ? kg(pack, 'pack', true, 'o peso da embalagem') : null
    if (Object.keys(e).length) { setErr(e); return toast('Confira os campos destacados.', 'err') }
    await saveProduct({ ...p, tare: t, unitWeight: w, packSize: k, freqDays: freqMode === 'sector' ? null : p.freqDays ?? 7, alertPercent: alertOn ? p.alertPercent ?? 20 : null, reviewed: true })
    toast('Produto salvo')
    nav(-1)
  }

  const remove = async () => {
    if (await productHasHistory(p.id)) {
      if (await confirm({ title: 'Inativar produto?', message: 'Este produto tem contagens no histórico, então não pode ser excluído. Ele será inativado: sai das contagens novas, mas o histórico continua intacto.', confirmLabel: 'Inativar', danger: true })) { await patchProducts([p.id], { active: false }); toast('Produto inativado'); nav(-1) }
      return
    }
    if (await confirm({ title: 'Excluir produto?', message: `"${p.name}" será excluído definitivamente. Não há contagens registradas para ele.`, confirmLabel: 'Excluir', danger: true })) { await deleteProduct(p.id); toast('Produto excluído'); nav(-1) }
  }

  const MethodCard = ({ m, desc }: { m: Method; desc: string }) => (
    <button onClick={() => setMethod(m)} aria-pressed={p.method === m} data-testid={`method-${m}`} className={cx('w-full text-left rounded-xl border-2 p-3 transition', p.method === m ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white')}>
      <p className="font-bold">{METHOD_LABEL[m]}</p><p className="text-sm text-slate-500">{desc}</p>
    </button>
  )
  const W = ({ value, onChange, k, label, hint }: { value: string; onChange: (v: string) => void; k: string; label: string; hint?: string }) => (
    <Field label={`${label} (${u})`} error={err[k]} hint={hint}><input className={inputCls} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} /></Field>
  )
  const UnitSel = (
    <Field label="Os pesos são digitados em" hint="O resultado é sempre calculado e guardado em kg.">
      <select className={inputCls} value={u} onChange={(e) => up({ inputUnit: e.target.value as WeightUnit })}><option value="kg">Quilogramas (kg)</option><option value="g">Gramas (g)</option></select>
    </Field>
  )

  return (
    <Page title={isNew ? 'Novo produto' : 'Editar produto'} back={() => nav(-1)}>
      <Card className="p-4 space-y-4">
        <Field label="Nome" error={err.name}><input className={inputCls} value={p.name} onChange={(e) => up({ name: e.target.value })} data-testid="p-name" placeholder="Ex.: MUÇARELA" /></Field>
        <Field label="Setor"><select className={inputCls} value={p.sectorId} onChange={(e) => up({ sectorId: e.target.value })} data-testid="p-sector">{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <div className="flex gap-6">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-blue-600" checked={p.active} onChange={(e) => up({ active: e.target.checked })} /> Ativo</label>
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-blue-600" checked={p.favorite} onChange={(e) => up({ favorite: e.target.checked })} /> Favorito</label>
        </div>
      </Card>

      <section className="space-y-2">
        <h2 className="font-bold">Como este produto é contado?</h2>
        <MethodCard m="unit" desc="Só a quantidade. Ex.: 24 latas." />
        <MethodCard m="weight" desc="Peso direto. Ex.: 8,450 kg." />
        <MethodCard m="weight_tare" desc="Peso bruto − tara do recipiente = peso líquido." />
        <MethodCard m="unit_weight" desc="Unidades × peso de cada: 12 × 350 g = 4,200 kg." />
        <MethodCard m="combined" desc="Embalagens fechadas + parte aberta. Ex.: 5 × 1 kg + 350 g." />
      </section>

      <Card className="p-4 space-y-4">
        <h2 className="font-bold">Detalhes do método</h2>
        {p.method === 'unit' && (
          <>
            <Field label="Unidade de medida"><select className={inputCls} value={['un', 'cx', 'pct', 'fardo', 'lata', 'garrafa'].includes(p.unit) ? p.unit : 'un'} onChange={(e) => up({ unit: e.target.value })}>{['un', 'cx', 'pct', 'fardo', 'lata', 'garrafa'].map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Casas decimais"><select className={inputCls} value={p.decimals} onChange={(e) => up({ decimals: +e.target.value })}>{[0, 1, 2, 3].map((x) => <option key={x}>{x}</option>)}</select></Field>
          </>
        )}
        {p.method === 'weight' && <>{UnitSel}<Field label="Casas decimais (kg)"><select className={inputCls} value={p.decimals} onChange={(e) => up({ decimals: +e.target.value })}>{[0, 1, 2, 3].map((x) => <option key={x}>{x}</option>)}</select></Field></>}
        {p.method === 'weight_tare' && (
          <>
            {UnitSel}
            <Field label="Como a tara é informada?">
              <select className={inputCls} value={p.tareMode} onChange={(e) => up({ tareMode: e.target.value as TareMode })} data-testid="p-taremode">
                <option value="manual">Digitada na hora da contagem</option>
                <option value="fixed">Tara fixa cadastrada</option>
                <option value="container">Recipiente individual × quantidade de recipientes</option>
              </select>
            </Field>
            {p.tareMode !== 'manual' && <W k="tare" label={p.tareMode === 'fixed' ? 'Tara fixa' : 'Tara de cada recipiente'} value={tare} onChange={setTare} hint={p.tareMode === 'container' ? 'Na contagem você informa quantos recipientes: 3 × 0,300 = 0,900 kg.' : undefined} />}
            <Field label="Casas decimais (kg)"><select className={inputCls} value={p.decimals} onChange={(e) => up({ decimals: +e.target.value })}>{[0, 1, 2, 3].map((x) => <option key={x}>{x}</option>)}</select></Field>
          </>
        )}
        {p.method === 'unit_weight' && <>{UnitSel}<W k="uw" label="Peso de cada unidade" value={uw} onChange={setUw} /><Field label="Casas decimais (kg)"><select className={inputCls} value={p.decimals} onChange={(e) => up({ decimals: +e.target.value })}>{[0, 1, 2, 3].map((x) => <option key={x}>{x}</option>)}</select></Field></>}
        {p.method === 'combined' && <>{UnitSel}<W k="pack" label="Peso de cada embalagem fechada" value={pack} onChange={setPack} /><Field label="Casas decimais (kg)"><select className={inputCls} value={p.decimals} onChange={(e) => up({ decimals: +e.target.value })}>{[0, 1, 2, 3].map((x) => <option key={x}>{x}</option>)}</select></Field></>}
      </Card>

      <Card className="p-4 space-y-4">
        <h2 className="font-bold">Frequência e alertas</h2>
        <Field label="Frequência de contagem">
          <select className={inputCls} value={freqMode} onChange={(e) => setFreqMode(e.target.value)}>
            <option value="sector">Usar a do setor ({sector?.freqDays ? `a cada ${sector.freqDays} dia${sector.freqDays > 1 ? 's' : ''}` : 'não definida'})</option>
            <option value="own">Definir para este produto</option>
          </select>
        </Field>
        {freqMode === 'own' && <Field label="A cada quantos dias?"><input className={inputCls} inputMode="numeric" value={p.freqDays ?? ''} onChange={(e) => up({ freqDays: e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value.replace(/\D/g, '')) || 1)) })} data-testid="p-freq" placeholder="7" /></Field>}
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-blue-600" checked={alertOn} onChange={(e) => setAlertOn(e.target.checked)} /> Limite de alerta próprio para este produto</label>
        {alertOn && <Field label="Destacar diferença a partir de (%)"><input className={inputCls} inputMode="decimal" value={p.alertPercent ?? ''} onChange={(e) => up({ alertPercent: parseNum(e.target.value)?.toNumber() ?? null })} /></Field>}
        <Field label="Observações"><textarea className={cx(inputCls, 'h-20 py-3')} value={p.notes} onChange={(e) => up({ notes: e.target.value })} /></Field>
      </Card>

      <Button full size="lg" onClick={save} data-testid="p-save">Salvar produto</Button>
      {!isNew && <Button full variant="ghost" className="!text-red-600" onClick={remove}>Excluir / inativar produto</Button>}
    </Page>
  )
}

/* ---------------- setores ---------------- */
export function Sectors() {
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const sectors = useSectors()
  const products = useProducts()
  const [name, setName] = useState('')
  const [edit, setEdit] = useState<string | null>(null)
  const e = sectors.find((s) => s.id === edit)
  const [ename, setEname] = useState('')
  const [efreq, setEfreq] = useState('')
  const open = (id: string) => { const s = sectors.find((x) => x.id === id)!; setEname(s.name); setEfreq(s.freqDays?.toString() ?? ''); setEdit(id) }
  const saveEdit = async () => {
    if (!ename.trim()) return toast('Informe o nome', 'err')
    const f = efreq.trim() === '' ? null : Math.floor(Number(efreq))
    if (f != null && (!Number.isFinite(f) || f < 1)) return toast('Frequência inválida', 'err')
    await updateSector(edit!, { name: ename.trim(), freqDays: f })
    setEdit(null)
    toast('Setor salvo')
  }
  return (
    <Page title="Setores" back={() => nav(-1)}>
      <Card className="p-3 flex gap-2">
        <input className={inputCls} placeholder="Novo setor" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do novo setor" data-testid="new-sector" />
        <Button onClick={async () => { if (!name.trim()) return; await addSector(name, 7); setName(''); toast('Setor criado') }} data-testid="add-sector"><Plus size={18} /> Criar</Button>
      </Card>
      <Card className="divide-y divide-slate-100">
        {sectors.map((s, i) => (
          <div key={s.id} className={cx('flex items-center gap-2 pl-4 pr-1 py-3', !s.active && 'opacity-50')}>
            <button className="flex-1 text-left min-w-0" onClick={() => open(s.id)}>
              <p className="font-bold truncate">{s.name}</p>
              <p className="text-xs text-slate-500">{products.filter((p) => p.sectorId === s.id && p.active).length} produtos · {s.freqDays ? `a cada ${s.freqDays} dia${s.freqDays > 1 ? 's' : ''}` : 'sem frequência'}{!s.active && ' · inativo'}</p>
            </button>
            <button aria-label="Subir" disabled={i === 0} className="h-11 w-11 grid place-items-center text-slate-500 disabled:opacity-20" onClick={() => moveSector(s.id, -1)}><ArrowUp size={18} /></button>
            <button aria-label="Descer" disabled={i === sectors.length - 1} className="h-11 w-11 grid place-items-center text-slate-500 disabled:opacity-20" onClick={() => moveSector(s.id, 1)}><ArrowDown size={18} /></button>
          </div>
        ))}
      </Card>
      <Sheet open={!!e} onClose={() => setEdit(null)} title="Editar setor" footer={<Button full size="lg" onClick={saveEdit} data-testid="sector-save">Salvar</Button>}>
        <Field label="Nome"><input className={inputCls} value={ename} onChange={(x) => setEname(x.target.value)} aria-label="Nome do setor" /></Field>
        <Field label="Contar a cada quantos dias?" hint="Vazio = sem frequência. Cada produto pode ter a sua própria."><input className={inputCls} inputMode="numeric" value={efreq} onChange={(x) => setEfreq(x.target.value.replace(/\D/g, ''))} aria-label="Frequência em dias" data-testid="sector-freq" /></Field>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-blue-600" checked={e?.active ?? true} onChange={(x) => updateSector(edit!, { active: x.target.checked })} /> Setor ativo</label>
        <Button variant="ghost" className="!text-red-600" onClick={async () => {
          if (!(await confirm({ title: 'Excluir setor?', message: 'Só é possível excluir setores sem produtos.', confirmLabel: 'Excluir', danger: true }))) return
          const r = await deleteSector(edit!)
          if (r === 'has_products') toast('O setor ainda tem produtos. Mova ou exclua os produtos antes (ou deixe o setor inativo).', 'err')
          else { setEdit(null); toast('Setor excluído') }
        }}>Excluir setor</Button>
      </Sheet>
    </Page>
  )
}
