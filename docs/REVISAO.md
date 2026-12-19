# Revisão do app (UI · UX · acessibilidade · front-end/PWA · QA · operação)

> Feita sobre o código-fonte real, com testes automatizados (47 unitários + 87 verificações no Chromium em 412×915).
> **Não foi testado em aparelho Android físico nem com leitor de tela real** — ver checklist (seção 6) para você repetir.
> Nenhum formato de dados mudou (Dexie v1 intacto) → **nenhuma migração necessária**; contagens e produtos já salvos continuam valendo.

## 1. As 10 melhorias de maior impacto
1. **Tocar no setor já abre a contagem** (antes: checkbox + card + seta). Seleção de vários virou um modo explícito "Contar vários setores"; o card mostra "Continuar · 3/7" quando há rascunho.
2. **"Está zerado"**: registra 0 explícito em 1 toque; campo vazio continua sendo "não contado" (placeholder agora "digite", não "0").
3. **Pular / Anterior** em cada produto e atalhos "↓ setor" em contagens de vários setores: dá para ir e voltar à vontade.
4. **Avisos (toasts)** no topo, de passagem, um por vez, somem ao trocar de tela e nunca mais cobrem lista/botão +.
5. **Revisão em lote**: "Confirmar os N como estão" + edição em lote com **tara em gramas** (ex.: 320 g por GN para todos os selecionados).
6. **Corrigir nomes** (Mais › Corrigir nomes): acentos/grafia (AÇÚCAR, THAI, CRUMBS, ÁGUA COM GÁS…) com lista para desmarcar; histórico mantém o nome da época.
7. **Zoom liberado** (removido `maximum-scale=1`) e foco visível.
8. **Alvos de toque ≥ 44 px** (voltar, favoritar, setas, chips, botões pequenos).
9. **Chips sem barra de rolagem** (rolam com o dedo).
10. **Lembrete de backup** (nunca fez / > 7 dias) e **totais por produto** no PDF consolidado (soma o mesmo produto de setores diferentes, só na mesma unidade).

## 2. Tabela de problemas
| ID | Tela | Descrição | Reproduzir | Gravidade | Especialista | Correção |
|---|---|---|---|---|---|---|
| P1 | Global | Toast "166 produtos…" parava na tela e cobria lista/botão + | Onboarding → trocar de aba | Alta | UX/Front | Toasts no topo, 1 por vez, 1,9 s, `pointer-events:none`, limpam na troca de rota (`clearOldToasts`) |
| P2 | Produtos/Contagem | Barra de rolagem visível nos chips | Abrir Produtos | Baixa | UI | `.no-scrollbar` |
| P3 | Global | Zoom bloqueado (`maximum-scale=1`) | Pinça na tela | Alta (WCAG 1.4.4) | A11y | Removido |
| P4 | Contar | 3 áreas de toque por setor | Abrir Contar | Alta | UX | Card inteiro = contar; modo "vários setores" separado |
| P5 | Contagem | Placeholder "0" parecia valor; sem jeito de registrar zero | Abrir produto | **Crítica** (estoque zero ≠ não contado) | UX/Operação | Placeholder "digite", botão "Está zerado", dica de microcopy |
| P6 | Produtos | 166 em "Revisar", sem revisão em lote | Importar | Média | UX | "Confirmar os N como estão" + edição em lote com tara |
| P7 | Relatório | Item repetido em setores (CX 7) | Contar em 2 setores | Média | Operação | Cada setor segue separado; seção nova "Totais por produto" soma mesma unidade |
| P8 | Importação | Nomes sem acento/erros (AÇUCAR, THAY, BRUMBS) | Ver Produtos | Baixa | Operação | Tela Corrigir nomes |
| P9 | Contagem | Difícil voltar/pular | Contar setor grande | Alta | UX | Anterior/Pular; chips de setor; cada setor é uma sessão própria e finaliza sozinho |
| P10 | Global | Botões 32–40 px (estrela, voltar, setas, chips, "Selecionar") | Medir | Média | A11y | Mínimo 44 px |
| P11 | Contagem | Nº de recipientes 0 gerava tara 0 sem aviso | Tara por GN, GN=0 | Média | QA | Exige ≥ 1 |
| P12 | Contagem | Número gigante aceito | Digitar 99999999 | Baixa | QA | Limite 1.000.000 |
| P13 | Contagem | Campos vazios em vermelho antes de digitar | Abrir produto | Baixa | UI | Erro só após digitar (já corrigido antes) |
| P14 | Global | Texto secundário `slate-400` (contraste 2,6:1) | Ver datas/setor | Baixa | A11y | `slate-500` (4,8:1) |
| P15 | Início | Sem lembrete de backup (dados só no aparelho) | Usar sem backup | Alta | Front/PWA | Cartão de lembrete |
| P16 | Dados | Limpar dados do navegador apaga tudo | — | Alta | PWA | Mitigado: `storage.persist()`, instalar o app, lembrete e backup |

Verificado e **sem problema**: vírgula/ponto, tara > bruto, negativo, texto, recarregar no meio da contagem, 2 setores em sessões distintas, PDF ruim/backup inválido (recusados sem alterar dados), backup antigo (mesma versão de formato).
Observação: o texto do pedido cita "tara padrão 320 g por GN"; essa regra existe como *Tara por recipiente × quantidade* — agora configurável em lote.

## 3. Fluxo de contagem (novo)
```
CONTAR                         CONTAGEM DO SETOR                      FINALIZAR
┌──────────────────────┐       ┌───────────────────────────────┐      ┌────────────────────────┐
│ Toque no setor…      │ 1 toque│ ‹ Freezer          18/12/2026 │      │ 5 de 5 contados        │
│ ┌──────────────────┐ │──────▶ │ 1 de 5 contados  restam 4 20% │ ───▶ │ Responsável [Ana     ] │
│ │Freezer   Contar ›│ │       │ [Todos][Pendentes][Contados]★  │      │ Observações  [      ]  │
│ │5 prod · 7 dias   │ │       │ ✔ GORGONZOLA  5,150 kg         │      │ [Finalizar e salvar]   │
│ │[1 pendente]      │ │       │ ┌ FRANGO DESFIADO ───────────┐│      └────────────────────────┘
│ └──────────────────┘ │       │ │ Peso bruto  [ 5,800 ] kg   ││
│ Contar vários setores│       │ │ Tara        [ 0,320 ] kg   ││  Salvar = 1 toque (ou Enter no teclado)
└──────────────────────┘       │ │ Peso líquido  5,480 kg     ││  Digitar → "Salvar e próximo" → próximo item aberto já com teclado
                               │ │ [Salvar e próximo]         ││
                               │ │ [‹ Anterior][Está zerado][Pular ›]
                               │ └────────────────────────────┘│
                               │ [Finalizar contagem]           │
                               └───────────────────────────────┘
```
Toques por produto: **unidade = digitar + 1 toque** (Salvar e próximo); **zero = 1 toque**; **peso com tara fixa/por GN = 2 campos + 1 toque**; pular = 1 toque. O setor é uma sessão própria: pode finalizar só ele, sair e voltar (rascunho) quando quiser.

## 4. Guia visual curto
- Cor principal `#1d4ed8` (hover/pressed `#1e40af`), fundo `#f4f7fb`, cartões brancos raio 16, sombra suave. Verde = contado, âmbar = pendente/atenção, vermelho = atrasado/erro.
- Fonte Inter/sistema; títulos 18–20 bold; corpo 15–16; apoio 13–14 (nunca < 12); números tabulares.
- Espaçamento múltiplo de 4; alvos ≥ 44 px; campos de contagem 56 px com texto 24 px.
- Componentes: Card, Button (primary/soft/outline/danger; sm 44, md 44, lg 56), Chip, Progress, Sheet (folha inferior), Toast (topo), Confirm.
- **Modo escuro: não implementado** (exige revisar todas as telas e o contraste; fica para a v2).

## 5. Código
Todo o código está no repositório (arquivos completos, `src/`). Alterações desta rodada: `index.html`, `src/index.css`, `src/components/ui.tsx`, `src/App.tsx`, `src/lib/calc.ts`, `src/lib/names.ts` (novo), `src/pages/{CountSession,CountStart,Products,Dashboard,More,FixNames}.tsx`, `src/pdf/report.ts`, testes e `e2e/`.

## 6. Checklist para repetir no celular (depois do deploy)
1. Abra o link, **atualize a página 2×** (o app novo entra na 2ª abertura). Desinstalar não é necessário.
2. Pinça para dar zoom: deve funcionar.
3. Contar → toque em **Freezer**: abre direto. Digite um valor, **Salvar e próximo**; toque **Pular**, **Anterior**, **Está zerado**.
4. Troque de aba logo após salvar: nenhum aviso deve ficar parado.
5. Produtos › Para revisar › **Confirmar os N como estão** (ou Selecionar → Editar em lote → Peso com tara → por recipiente → 320 g).
6. Mais › **Corrigir nomes** › aplicar.
7. Contagem com GN = 0 → erro; digitar 99999999 → erro; tara maior que o bruto → erro; vírgula e ponto dão o mesmo resultado.
8. Sair do app no meio da contagem, reabrir: valores continuam.
9. **Modo avião**: abrir e contar; gerar PDF (Ver/Baixar/WhatsApp).
10. Mais › Backup › Exportar; confira o arquivo e o aviso de "último backup".
11. Dentro da câmara fria (sem sinal): contar um setor inteiro e finalizar.

## 7. Próxima versão (não feito agora)
Modo escuro; pedido de compra (estoque mínimo/ideal por produto, sugerido = ideal − contado); foto/código de barras; várias pessoas/aparelhos com sincronização; gráfico de histórico por produto; lembrete push; contagem por voz; unidades de compra (caixa de 12); exportar CSV/Excel; mover produto entre setores arrastando.
