# Contagem de Estoque (PWA)

App web instalável (Android) para contagem periódica de estoque. 100% offline, dados no próprio aparelho (IndexedDB).

## Rodar
```bash
npm install
npm run dev            # desenvolvimento
npm run build && npm run preview   # versão de produção (http://localhost:4173)
npm test               # 43 testes unitários/dados/PDF
npm run e2e            # 69 verificações no Chromium (precisa do preview rodando)
```
Para instalar no celular, publique a pasta `dist/` em qualquer hospedagem estática com **HTTPS**
(GitHub Pages, Netlify, Cloudflare Pages…). No Chrome do Android: menu ⋮ › Instalar aplicativo.

## Estrutura
- `reference/` PDFs originais (somente leitura, intactos).
- `src/lib` cálculo decimal, periodicidade, comparação, sugestões.
- `src/db` Dexie/IndexedDB, regras (sessões, revisões, importação) e backup.
- `src/pdf` leitura de PDF (`parse`, `plan`) e relatórios (`report`).
- `src/pages`, `src/components` interface.
- `docs/ARQUITETURA.md` decisões técnicas e auditoria.
