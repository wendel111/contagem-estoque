# Arquitetura e decisões

## 1. Análise dos PDFs
Foram enviados **4** PDFs (não 2): 8 setores, 166 produtos, 6–7 colunas de data **em branco** em todos.

| PDF | Setor | Itens |
|---|---|---|
| Estoque Seco e Freezer | Estoque Seco / Freezer | 31 / 5 |
| Frente de Loja e Geladeira | Frente de Loja / Geladeira de Bebidas | 7 / 26 |
| Câmara Fria | Câmara Fria / Câmara Fria Bebidas | 26 / 26 |
| Make e Mesa de Corte | Mesa de Corte / Makeline | 16 / 29 |

Ambiguidades identificadas e como foram tratadas:
- Mesmo nome em setores diferentes (Nutella, Muçarela, Frango…): **produtos distintos por setor** (cada local tem estoque próprio). Duplicata = mesmo nome **dentro do mesmo setor**.
- Erro de digitação entre PDFs ("BISCOFF BRUMBS" × "CRUMBS"): preservado como veio; o importador sinaliza nomes parecidos.
- Colunas de data vazias: detectadas (7) mas **não** viram frequência; frequência é configuração do setor/produto.
- Frequências: só as 4 dadas como exemplo foram aplicadas (Seco 7, Freezer 7, Frente 3, Geladeira 1). Os demais setores receberam **7 dias (suposição, editável)**.
- Método de contagem não consta nos PDFs: é **sugerido** (bebidas/caixas = unidade; Freezer/Câmara Fria/Makeline = peso com tara manual; resto = unidade) e todo item fica marcado **"Revisar"** até o usuário confirmar.

## 2. Stack
React 19 + TypeScript + Tailwind 4 + Vite, `vite-plugin-pwa` (Workbox), **Dexie/IndexedDB**, `decimal.js`, `pdfjs-dist` (leitura), `jsPDF` + `autotable` (relatórios).
**Supabase não foi usado de propósito**: o requisito crítico é nunca perder contagem sem internet e a loja tem um único aparelho/usuário; um backend adicionaria contas, conflitos de sincronização e custo sem necessidade. Os registros já têm UUID e `updatedAt`, então acrescentar sincronização depois não exige migrar dados. Enquanto isso, a proteção é **backup/restauração** em arquivo.

## 3. Modelo de dados (decisões que afetam a estrutura)
- Valores **sempre texto decimal** (nunca `float`); cálculo com `decimal.js`; arredondamento `ROUND_HALF_UP` nas casas do produto; resultado de peso guardado em kg.
- `Entry` guarda **snapshot** (nome, setor, método, unidade) + o que foi digitado (`raw`): editar/excluir produto depois nunca altera o histórico.
- Rascunho = `Session(status=draft)` gravada a cada digitação. Finalizar grava só itens contados; "completa/parcial" é calculado.
- Correção = nova `Session` (revisão) com `revisionOf`; a original recebe `supersededBy` mas **permanece intacta**; as diferenças ficam em `changes`.
- Última contagem de cada produto = entrada mais recente entre sessões finalizadas vigentes (revisão substitui original).
- Produto com histórico **não pode ser excluído** (só inativado). Setor só é excluído se vazio.
- Importação **só adiciona**: nunca altera ou remove existentes; duplicados vêm desmarcados.

## 4. Auditoria (resumo)
Verificado por testes automatizados (43 unitários/dados + 69 verificações reais no Chromium em viewport de celular):
cálculos (unidade, peso, tara fixa/manual/recipientes, unid×peso, combinada, decimais, `0,1+0,2`), validações (negativo, texto, tara>bruto, inteiros), rascunho após recarregar, finalização parcial, referência sem copiar valores, comparação (−1,300 etc.), limites de alerta, correção com revisão, importação dos 4 PDFs reais e reimportação sem duplicar, backup→apagar→restaurar idêntico, backup adulterado/inválido recusado, PDFs (A4, paginação, valores, assinatura) lidos com `pdftotext`, e uso offline com Service Worker.

Defeitos encontrados e corrigidos na auditoria:
1. Rodapé/botão fixo "preso" ao `main` (animação com `fill-mode: both` criava containing block) → flutuava no meio da tela.
2. Falso positivo de "nome parecido" (MASSA 7 × MASSA 8) → nomes com números diferentes nunca são parecidos.
3. Campos vazios apareciam em vermelho antes de digitar.
4. Rótulo sobreposto no cabeçalho do PDF consolidado.
5. Quantidade de "unidades × peso" aceitava fração.

## 5. Limitações conhecidas
- **Não testado em aparelho Android físico** (só Chromium emulado). Compartilhar via WhatsApp usa Web Share com arquivo (Chrome Android suporta); sem suporte, baixa o PDF. "Imprimir" tenta imprimir direto e, se o navegador bloquear, baixa o PDF para imprimir pelo leitor.
- Sem sincronização entre aparelhos (por decisão acima). Dados vivem no navegador: limpar dados do site apaga tudo → faça backup periódico.
- Leitura de PDF exige PDF com texto (não escaneado). Estruturas muito diferentes caem na prévia editável.
