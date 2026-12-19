import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { db } from '../db/db'
import { useProducts, useSectors } from '../hooks'
import { Button, Card, Empty, Page, cx, useUi } from '../components/ui'
import { normName } from '../lib/ids'
import { suggestName } from '../lib/names'

/** Revisão em lote da grafia dos nomes importados. O histórico guarda o nome da época: nada é reescrito lá. */
export default function FixNames() {
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const products = useProducts()
  const sectors = useSectors()
  const list = useMemo(() => {
    const out: { id: string; from: string; to: string; sector: string; clash: boolean }[] = []
    for (const p of products) {
      const to = suggestName(p.name)
      if (to !== p.name) {
        const clash = products.some((o) => o.id !== p.id && o.sectorId === p.sectorId && normName(o.name) === normName(to))
        out.push({ id: p.id, from: p.name, to, sector: sectors.find((s) => s.id === p.sectorId)?.name ?? '', clash })
      }
    }
    return out
  }, [products, sectors])
  const [off, setOff] = useState<string[]>([])
  const chosen = list.filter((x) => !off.includes(x.id) && !x.clash)

  const apply = async () => {
    if (!(await confirm({ title: `Corrigir ${chosen.length} nomes?`, message: 'Só o nome muda. Contagens antigas continuam ligadas ao produto e mantêm o nome que tinham na época.', confirmLabel: 'Corrigir' }))) return
    await db.transaction('rw', db.products, async () => {
      for (const x of chosen) await db.products.update(x.id, { name: x.to, updatedAt: Date.now() })
    })
    toast(`${chosen.length} nomes corrigidos`)
    nav(-1)
  }

  return (
    <Page title="Corrigir nomes" back={() => nav(-1)}>
      {list.length === 0 ? (
        <Empty icon={<CheckCircle2 size={30} />} title="Nada a corrigir" text="Não encontrei acentos faltando nem erros de grafia conhecidos." />
      ) : (
        <>
          <p className="text-sm text-slate-600">Sugestões de acento e grafia. Desmarque o que não quiser mudar. Você também pode editar qualquer nome em Produtos.</p>
          <Card className="divide-y divide-slate-100">
            {list.map((x) => {
              const on = !off.includes(x.id) && !x.clash
              return (
                <label key={x.id} className={cx('flex items-center gap-3 px-4 py-3 min-h-[56px]', x.clash && 'opacity-60')}>
                  <input type="checkbox" className="h-6 w-6 accent-blue-600" checked={on} disabled={x.clash} onChange={() => setOff(on ? [...off, x.id] : off.filter((i) => i !== x.id))} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-slate-500 line-through truncate">{x.from}</span>
                    <span className="block font-semibold truncate">{x.to}</span>
                    <span className="block text-xs text-slate-500">{x.sector}{x.clash ? ' · já existe um produto com esse nome no setor' : ''}</span>
                  </span>
                </label>
              )
            })}
          </Card>
          <Button full size="lg" disabled={!chosen.length} onClick={apply} data-testid="fix-apply">Corrigir {chosen.length} nome{chosen.length === 1 ? '' : 's'}</Button>
        </>
      )}
    </Page>
  )
}
