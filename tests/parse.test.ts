import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { parsePdfDocument } from '../src/pdf/parse'

const ref = path.resolve(__dirname, '../reference')
const load = async (f: string) => parsePdfDocument(await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ref, f))), useSystemFonts: true }).promise, OPS)

describe('importação dos 4 PDFs de referência', () => {
  it('Estoque Seco e Freezer', async () => {
    const r = await load('Estoque_Seco_e_Freezer___Fabri.pdf')
    expect(r.sectors.map((s) => s.name)).toEqual(['ESTOQUE SECO', 'FREEZER'])
    expect(r.sectors[0].products.length).toBe(31)
    expect(r.sectors[0].products[0]).toBe('NUTELLA')
    expect(r.sectors[0].products.at(-1)).toBe('CX 16')
    expect(r.sectors[1].products).toEqual(['GORGONZOLA', 'FRANGO DESFIADO', 'FRANGO GRELHADO', 'PANE ROMANO', 'MUÇARELA'])
    expect(r.dateColumns.count).toBe(7)
    expect(r.sectors.flatMap((s) => s.products)).not.toContain('DATAS')
  })
  it('Frente de Loja e Geladeira de Bebidas', async () => {
    const r = await load('Frente_de_Loja_e_Geladeira_de_Bebidas___Fabri.pdf')
    expect(r.sectors.map((s) => [s.name, s.products.length])).toEqual([['FRENTE DE LOJA', 7], ['GELADEIRA DE BEBIDAS', 26]])
  })
  it('Câmara fria e Câmara fria bebidas', async () => {
    const r = await load('Camara_fria_e_Camara_fria_Bebidas___Fabri.pdf')
    expect(r.sectors.map((s) => [s.name, s.products.length])).toEqual([['CAMARA FRIA', 26], ['CAMARA FRIA BEBIDAS', 26]])
  })
  it('Mesa de corte e Makeline', async () => {
    const r = await load('Make_e_Mesa_de_Corte___Fabri.pdf')
    expect(r.sectors.map((s) => [s.name, s.products.length])).toEqual([['MESA DE CORTE', 16], ['MAKELINE', 29]])
  })
})
