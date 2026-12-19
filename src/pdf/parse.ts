/**
 * Leitura estrutural de PDFs de planilha de estoque.
 * Recebe um PDFDocumentProxy do pdf.js (navegador ou Node) e devolve setores/produtos
 * "candidatos". NUNCA grava nada: o resultado vai para a tela de prévia, onde o usuário confirma.
 */
export interface ParsedSector {
  name: string
  products: string[]
}
export interface ParsedPdf {
  sectors: ParsedSector[]
  dateColumns: { count: number | null; labels: string[] }
  warnings: string[]
  pages: number
}

interface Cell { str: string; x: number; x2: number }
interface Line { y: number; page: number; cells: Cell[]; text: string; x: number; x2: number }

const HEADER_TOKENS = new Set(['DATAS', 'DATA', 'SETOR/ITENS', 'SETOR / ITENS', 'ITENS', 'ITEM', 'SETOR', 'PRODUTO', 'PRODUTOS', 'DESCRICAO', 'DESCRIÇÃO'])
const DATE_RE = /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$/

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

async function readLines(doc: any, ops?: any): Promise<{ lines: Line[]; vlines: number[][] }> {
  const lines: Line[] = []
  const vlines: number[][] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const items = (tc.items as any[])
      .filter((i) => typeof i.str === 'string' && i.str.trim() !== '')
      .map((i) => ({ str: clean(i.str), x: i.transform[4] as number, y: i.transform[5] as number, w: i.width as number }))
    items.sort((a, b) => b.y - a.y || a.x - b.x)
    const rows: { y: number; items: typeof items }[] = []
    for (const it of items) {
      const row = rows.find((r) => Math.abs(r.y - it.y) <= 2.5)
      if (row) row.items.push(it)
      else rows.push({ y: it.y, items: [it] })
    }
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x)
      // junta pedaços próximos (palavras) em células; gaps grandes viram células separadas
      const cells: Cell[] = []
      for (const it of r.items) {
        const last = cells[cells.length - 1]
        if (last && it.x - last.x2 < 14) {
          last.str += ' ' + it.str
          last.x2 = it.x + it.w
        } else cells.push({ str: it.str, x: it.x, x2: it.x + it.w })
      }
      lines.push({ y: r.y, page: p, cells, text: cells[0].str, x: cells[0].x, x2: cells[0].x2 })
    }
    lines.sort((a, b) => a.page - b.page || b.y - a.y)
    vlines.push(ops ? await verticalLines(page, ops) : [])
  }
  return { lines, vlines }
}

/** Posições X das linhas verticais desenhadas (bordas de coluna). Best-effort: falha => []. */
async function verticalLines(page: any, OPS: any): Promise<number[]> {
  try {
    const ops = await page.getOperatorList()
    const xs: number[] = []
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== OPS.constructPath) continue
      const data = ops.argsArray[i][1]?.[0]
      if (!data) continue
      const arr: number[] = Array.from(Object.keys(data).length ? (Object.values(data) as number[]) : data)
      // formato: 0=moveTo(x,y) 1=lineTo(x,y) 2=curve(6) 3=quad(4) 4=close
      const pts: [number, number][] = []
      for (let k = 0; k < arr.length; ) {
        const op = arr[k]
        if (op === 0 || op === 1) { pts.push([arr[k + 1], arr[k + 2]]); k += 3 }
        else if (op === 2) k += 7
        else if (op === 3) k += 5
        else k += 1
      }
      for (let k = 1; k < pts.length; k++) {
        const [x1, y1] = pts[k - 1], [x2, y2] = pts[k]
        if (Math.abs(x1 - x2) < 0.5 && Math.abs(y1 - y2) > 8) xs.push(Math.round(x1))
      }
    }
    return [...new Set(xs)].sort((a, b) => a - b)
  } catch {
    return []
  }
}

/** `OPS`: tabela de operadores do pdf.js (permite contar colunas desenhadas). Opcional. */
export async function parsePdfDocument(doc: any, OPS?: any): Promise<ParsedPdf> {
  const warnings: string[] = []
  const { lines, vlines } = await readLines(doc, OPS)
  if (!lines.length) {
    return { sectors: [], dateColumns: { count: null, labels: [] }, warnings: ['Nenhum texto encontrado. O PDF pode ser uma imagem escaneada (sem texto selecionável).'], pages: doc.numPages }
  }

  // Margem esquerda dos itens = X mais frequente da primeira célula
  const freq = new Map<number, number>()
  for (const l of lines) freq.set(Math.round(l.x), (freq.get(Math.round(l.x)) ?? 0) + 1)
  const margin = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]

  const labels: string[] = []
  const sectors: ParsedSector[] = []
  let cur: ParsedSector | null = null
  for (const l of lines) {
    for (const c of l.cells.slice(1)) if (DATE_RE.test(c.str) || HEADER_TOKENS.has(c.str.toUpperCase())) labels.push(c.str)
    const first = l.cells[0].str
    const up = first.toUpperCase()
    if (HEADER_TOKENS.has(up)) {
      continue
    }
    const indented = l.x > margin + 10 // título centralizado/recuado = setor
    if (indented) {
      cur = { name: first, products: [] }
      sectors.push(cur)
      continue
    }
    if (DATE_RE.test(first)) {
      labels.push(first)
      continue
    }
    if (!cur) {
      cur = { name: 'Importados', products: [] }
      sectors.push(cur)
      warnings.push('Não foi possível identificar títulos de setor; os itens foram agrupados em "Importados". Ajuste na prévia.')
    }
    cur.products.push(first)
  }

  // Detecta colunas de data: linhas verticais dentro da tabela, à direita da coluna de itens
  let count: number | null = null
  const xs = vlines.flat()
  if (xs.length) {
    const maxX = Math.max(...lines.flatMap((l) => l.cells.map((c) => c.x2)))
    const itemCol = Math.max(...lines.filter((l) => Math.abs(l.x - margin) <= 2).map((l) => l.x2))
    const distinct: number[] = []
    for (const x of [...xs].sort((a, b) => a - b)) if (!distinct.length || x - distinct[distinct.length - 1] > 3) distinct.push(x)
    const right = distinct.filter((x) => x > itemCol)
    if (right.length >= 2) count = right.length - 1
    void maxX
  }
  const dateLabels = labels.filter((s) => DATE_RE.test(s))
  if (dateLabels.length) count = Math.max(count ?? 0, dateLabels.length)

  const total = sectors.reduce((n, s) => n + s.products.length, 0)
  if (total === 0) warnings.push('Nenhum produto identificado. Estrutura do PDF diferente do esperado.')
  for (const s of sectors) if (!s.products.length) warnings.push(`O setor "${s.name}" ficou sem itens — confira na prévia.`)
  return { sectors, dateColumns: { count, labels: dateLabels }, warnings, pages: doc.numPages }
}
