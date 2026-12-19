// Gera src/db/seed.json lendo os PDFs de referência com o MESMO parser usado no app.
import fs from 'fs'
import path from 'path'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { parsePdfDocument } from '../src/pdf/parse'

const ref = path.resolve(import.meta.dirname, '../reference')
const files = ['Estoque_Seco_e_Freezer___Fabri.pdf', 'Frente_de_Loja_e_Geladeira_de_Bebidas___Fabri.pdf', 'Camara_fria_e_Camara_fria_Bebidas___Fabri.pdf', 'Make_e_Mesa_de_Corte___Fabri.pdf']
const out: any = { sectors: [], dateColumns: { count: 7, labels: [] }, warnings: [], pages: files.length, sources: files }
for (const f of files) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ref, f))), useSystemFonts: true, verbosity: 0 }).promise
  const r = await parsePdfDocument(doc, OPS)
  out.sectors.push(...r.sectors)
}
fs.writeFileSync(path.resolve(import.meta.dirname, '../src/db/seed.json'), JSON.stringify(out, null, 1))
console.log(out.sectors.map((s: any) => `${s.name}: ${s.products.length}`).join('\n'))
