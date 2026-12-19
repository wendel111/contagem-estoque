import { normName } from './ids'

/** Palavras que vieram sem acento / com grafia errada nos PDFs. Troca só palavra inteira. */
const WORDS: Record<string, string> = {
  ACUCAR: 'AÇÚCAR', THAY: 'THAI', BRUMBS: 'CRUMBS', MARACUJA: 'MARACUJÁ', GUARANA: 'GUARANÁ',
  AGUA: 'ÁGUA', GAS: 'GÁS', OREGANO: 'ORÉGANO', PESSEGO: 'PÊSSEGO', FUBA: 'FUBÁ', CULINARIO: 'CULINÁRIO',
  BUFALA: 'BÚFALA', MANJERICAO: 'MANJERICÃO', REQUEIJAO: 'REQUEIJÃO', PIMENTAO: 'PIMENTÃO',
  PARMESAO: 'PARMESÃO', CAMARA: 'CÂMARA', CHAMPIGNON: 'CHAMPIGNON', DESCONGELANDO: 'DESCONGELANDO',
}

/** Sugere o nome corrigido (ou o mesmo nome, se nada a corrigir). Não mexe em números nem em siglas (CX, GN, 2LT). */
export function suggestName(name: string): string {
  return name
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((tok) => {
      const m = /^([^A-Za-zÀ-ÿ]*)([A-Za-zÀ-ÿ]+)([^A-Za-zÀ-ÿ]*)$/.exec(tok)
      if (!m) return tok
      const key = normName(m[2]).replace(/ /g, '')
      // troca se a palavra difere da grafia correta (ACUCAR, AÇUCAR → AÇÚCAR); se já está correta, fica igual
      return m[2] === m[2].toUpperCase() && WORDS[key] && WORDS[key] !== m[2] ? m[1] + WORDS[key] + m[3] : tok
    })
    .join(' ')
}
