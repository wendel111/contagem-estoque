import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { Decimal, fmt } from '../lib/num'
import { normName } from '../lib/ids'
import { fmtDate, fmtDateTime, fmtTime } from '../lib/dates'
import type { Entry, Product, Sector, Session, Settings } from '../lib/types'
import type { LastCount } from '../db/repo'

const BLUE: [number, number, number] = [29, 78, 216]
const SOFT: [number, number, number] = [239, 244, 255]
const GRAY: [number, number, number] = [100, 116, 139]
const M = 14 // margem (mm)

const s = (t: string) => t.replace(/[\u2212\u2013\u2014]/g, '-').replace(/\u00d7/g, 'x').replace(/[^\x00-\xff]/g, '?')

function frame(doc: jsPDF, store: string, title: string, generated: string) {
  const n = doc.getNumberOfPages()
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...BLUE)
    doc.text(s(store), M, 11)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GRAY)
    doc.text(s(title), W - M, 11, { align: 'right' })
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.5); doc.line(M, 14, W - M, 14)
    doc.setDrawColor(210, 218, 230); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12)
    doc.setFontSize(8)
    doc.text(s(`Gerado em ${generated}`), M, H - 7)
    doc.text(`Página ${i} de ${n}`, W - M, H - 7, { align: 'right' })
  }
}

function info(doc: jsPDF, y: number, rows: [string, string][]): number {
  const W = doc.internal.pageSize.getWidth()
  doc.setFillColor(...SOFT); doc.roundedRect(M, y, W - 2 * M, 6 + rows.length * 5.2, 2, 2, 'F')
  let yy = y + 6
  doc.setFontSize(9.5)
  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(60, 72, 95); doc.text(s(k), M + 4, yy)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(20, 30, 50)
    doc.text(doc.splitTextToSize(s(v), W - 2 * M - 52), M + 50, yy)
    yy += 5.2
  }
  return y + 6 + rows.length * 5.2 + 4
}

function sectorHeading(doc: jsPDF, y: number, name: string, extra = ''): number {
  const W = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...BLUE)
  doc.text(s(name.toUpperCase()), M, y + 4)
  if (extra) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRAY); doc.text(s(extra), W - M, y + 4, { align: 'right' }) }
  return y + 6
}

const lastY = (doc: jsPDF): number => (doc as any).lastAutoTable.finalY as number

const tableStyle = {
  styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, lineColor: [210, 218, 230] as [number, number, number], lineWidth: 0.2, textColor: [20, 30, 50] as [number, number, number], valign: 'middle' as const },
  headStyles: { fillColor: BLUE, textColor: 255, fontStyle: 'bold' as const, halign: 'left' as const },
  alternateRowStyles: { fillColor: [248, 250, 253] as [number, number, number] },
  margin: { left: M, right: M, top: 18, bottom: 16 },
}

const qtyText = (e: Entry) => fmt(e.result, e.decimals)
const kgText = (v?: string) => (v == null ? '' : fmt(v, 3))
const showDetail = (e: Entry) => e.method === 'weight_tare' || e.method === 'unit_weight' || e.method === 'combined'

function signature(doc: jsPDF, y: number) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  if (y > H - 50) { doc.addPage(); y = 24 }
  y += 16
  doc.setDrawColor(60, 72, 95); doc.setLineWidth(0.3)
  const half = (W - 2 * M - 12) / 2
  doc.line(M, y, M + half, y); doc.line(M + half + 12, y, W - M, y)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRAY)
  doc.text('Assinatura do responsável pela contagem', M, y + 4.5)
  doc.text('Conferido por / Data', M + half + 12, y + 4.5)
}

export function buildSessionPdf(sess: Session, st: Pick<Settings, 'storeName'>): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const at = sess.finishedAt ?? sess.startedAt
  const total = sess.productIds.length
  const counted = Object.values(sess.entries).filter((e) => e.done).length
  const rows: [string, string][] = [
    ['Data da contagem', fmtDate(at)],
    ['Horário', fmtTime(at)],
    ['Responsável', sess.responsible || '-'],
    ['Setores', sess.sectorNames.join(', ')],
    ['Produtos contados', `${counted} de ${total}${counted < total ? ' (contagem parcial)' : ''}`],
  ]
  if (sess.revisionOf) rows.push(['Revisão', `Nº ${sess.revisionNo} - corrige contagem original. Motivo: ${sess.revisionReason || '-'}`])
  let y = info(doc, 20, rows)

  const bySector = new Map<string, Entry[]>()
  for (const id of sess.productIds) {
    const e = sess.entries[id]
    if (!e?.done) continue
    if (!bySector.has(e.sectorName)) bySector.set(e.sectorName, [])
    bySector.get(e.sectorName)!.push(e)
  }
  for (const [name, list] of bySector) {
    if (y > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); y = 22 }
    y = sectorHeading(doc, y, name, `${list.length} produto(s)`)
    autoTable(doc, {
      ...tableStyle, startY: y,
      head: [['Produto', 'Peso bruto', 'Tara', 'Quantidade', 'Un.', 'Observações']],
      body: list.map((e) => {
        const obs = [showDetail(e) ? e.detail : '', e.note].filter(Boolean).join(' | ')
        return [s(e.productName), e.method === 'weight_tare' ? kgText(e.gross) + ' kg' : '', e.method === 'weight_tare' ? kgText(e.tare) + ' kg' : '', qtyText(e), e.unit, s(obs)]
      }),
      columnStyles: { 0: { cellWidth: 52 }, 1: { halign: 'right', cellWidth: 23 }, 2: { halign: 'right', cellWidth: 20 }, 3: { halign: 'right', fontStyle: 'bold', cellWidth: 24 }, 4: { cellWidth: 10 }, 5: { cellWidth: 'auto', fontSize: 7.5, textColor: [71, 85, 105] } },
    })
    y = lastY(doc) + 8
  }
  if (sess.notes) {
    if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 22 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(60, 72, 95); doc.text('Observações da contagem', M, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(20, 30, 50)
    const lines = doc.splitTextToSize(s(sess.notes), doc.internal.pageSize.getWidth() - 2 * M)
    doc.text(lines, M, y + 5)
    y += 6 + lines.length * 4.2
  }
  signature(doc, y)
  frame(doc, st.storeName, 'Relatório de contagem de estoque', fmtDateTime(Date.now()))
  return doc.output('blob')
}

export function buildConsolidatedPdf(args: { sectors: Sector[]; products: Product[]; last: Map<string, LastCount>; settings: Pick<Settings, 'storeName' | 'responsible'> }): Blob {
  const { sectors, products, last, settings } = args
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const now = Date.now()
  const active = products.filter((p) => p.active)
  const counted = active.filter((p) => last.has(p.id)).length
  let y = info(doc, 20, [
    ['Emitido em', fmtDateTime(now)],
    ['Responsável', settings.responsible || '-'],
    ['Setores', String(sectors.filter((x) => x.active).length)],
    ['Produtos com contagem', `${counted} de ${active.length}`],
  ])
  for (const sec of [...sectors].filter((x) => x.active).sort((a, b) => a.order - b.order)) {
    const list = active.filter((p) => p.sectorId === sec.id).sort((a, b) => a.order - b.order)
    if (!list.length) continue
    if (y > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); y = 22 }
    y = sectorHeading(doc, y, sec.name, `${list.length} produto(s)`)
    autoTable(doc, {
      ...tableStyle, startY: y,
      head: [['Produto', 'Data da contagem', 'Peso bruto', 'Tara', 'Quantidade', 'Un.']],
      body: list.map((p) => {
        const l = last.get(p.id)
        if (!l) return [s(p.name), 'Não contado', '', '', '', '']
        const e = l.entry
        return [s(p.name), fmtDateTime(l.at), e.method === 'weight_tare' ? kgText(e.gross) + ' kg' : '', e.method === 'weight_tare' ? kgText(e.tare) + ' kg' : '', qtyText(e), e.unit]
      }),
      columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 34 }, 2: { halign: 'right', cellWidth: 24 }, 3: { halign: 'right', cellWidth: 20 }, 4: { halign: 'right', fontStyle: 'bold', cellWidth: 26 }, 5: { cellWidth: 'auto' } },
      didParseCell: (d) => { if (d.section === 'body' && d.row.raw && (d.row.raw as string[])[1] === 'Não contado' && d.column.index === 1) d.cell.styles.textColor = [148, 163, 184] },
    })
    y = lastY(doc) + 8
  }
  // Totais por produto: mesmo nome em 2+ setores e mesma unidade (ex.: CX 7 no Estoque Seco e na Frente de Loja).
  // Cada setor continua separado acima; aqui só se soma o que está na mesma unidade. Útil para o pedido de compra.
  const groups = new Map<string, { name: string; unit: string; dec: number; secs: string[]; total: Decimal }>()
  for (const p of active) {
    const l = last.get(p.id)
    if (!l) continue
    const key = normName(p.name) + '|' + l.entry.unit
    const g = groups.get(key) ?? { name: p.name, unit: l.entry.unit, dec: l.entry.decimals, secs: [], total: new Decimal(0) }
    g.secs.push(sectors.find((x) => x.id === p.sectorId)?.name ?? '')
    g.total = g.total.plus(l.entry.result!)
    g.dec = Math.max(g.dec, l.entry.decimals)
    groups.set(key, g)
  }
  const multi = [...groups.values()].filter((g) => g.secs.length > 1).sort((a, b) => a.name.localeCompare(b.name))
  if (multi.length) {
    if (y > doc.internal.pageSize.getHeight() - 60) { doc.addPage(); y = 22 }
    y = sectorHeading(doc, y, 'Totais por produto (somando setores)', 'contagens de datas diferentes')
    autoTable(doc, {
      ...tableStyle, startY: y,
      head: [['Produto', 'Setores somados', 'Total', 'Un.']],
      body: multi.map((g) => [s(g.name), s(g.secs.join(' + ')), fmt(g.total, g.dec), g.unit]),
      columnStyles: { 0: { cellWidth: 55 }, 1: { cellWidth: 'auto', fontSize: 8 }, 2: { halign: 'right', fontStyle: 'bold', cellWidth: 26 }, 3: { cellWidth: 12 } },
    })
    y = lastY(doc) + 8
  }
  signature(doc, y)
  frame(doc, settings.storeName, 'Relatório consolidado de estoque', fmtDateTime(now))
  return doc.output('blob')
}
