# Relatório final — Modernização visual (modelo Precisão)

**Change:** `visual-modernization` · **Data:** 17 de dezembro de 2026
**Referência:** `docs/propostas-visuais/plano-precisao.md` · `precisao-claro.svg` · `precisao-escuro.svg`

## 1. Arquivos alterados

| Arquivo | Mudança |
|---|---|
| `apps/web/src/styles/tokens.css` | Superfícies, texto, bordas, acento e cores semânticas do modelo Precisão nos dois temas; `--app-bar-bg` neutro |
| `apps/web/src/ui/theme.ts` | `PALETTE_SWATCH.indigo` → `#5a45e6` |
| `apps/web/src/app/Shell.module.css` | `.appBar` neutro (51 px), marca com gradiente, ribbon em linha, aba ativa com realce suave + sublinhado |
| `apps/web/src/features/auth/ProfileMenu.module.css` | Avatar de acento sobre barra neutra |
| `apps/web/src/features/tasksheet/TaskSheet.module.css` | Barra compacta (43 px), `.addButton.primary`, colunas fixas opacas, divisórias leves, adornos de leitura |
| `apps/web/src/features/tasksheet/TaskSheet.tsx` | `ResourceReadout` e `PercentReadout` (só no ramo de leitura) + projeção `personByTask` |
| `apps/web/src/features/gantt/GanttView.module.css` | Grade discreta (`.gridRow` opacidade 0,7), estilo Plano (cantos 4 px, brilho reduzido no escuro) |
| `docs/Design.md` | §2 atualizado com a paleta Precisão |
| `e2e/visual-gantt.e2e.ts-snapshots/*.png` | 12 snapshots regenerados (diferenças revisadas e aprovadas) |

**Fora de CSS (declarado):** `TaskSheet.tsx` recebeu dois componentes visuais puros (`ResourceReadout`, `PercentReadout`) e um `useMemo` de projeção somente-leitura — sem hooks nos componentes, sem escrita em estado, sem alteração de `cellText`, editores, arraste ou impressão. `theme.ts` mudou apenas o valor de `PALETTE_SWATCH`. Nenhuma mudança em `packages/`, `apps/server/`, stores, comandos, API ou banco.

## 2. Comparação visual (antes/depois)

Capturas em `/tmp/opencode/captures/` (10 "antes" + 10 "depois": 1680×1000, 1440×900, 1280×720, 680×500 nos dois temas, + painel de detalhes).

**Critério visual atendido:** o topo perdeu o bloco saturado, as ações ocupam menos altura, a marca e a ação principal concentram o acento, grupos e seleção se distinguem, vínculos ficam legíveis e a área útil do cronograma não diminuiu.

## 3. Diferenças deliberadas em relação aos SVGs

| Elemento do SVG | Decisão (conforme plano §2) |
|---|---|
| Trilho vertical de ícones | Não implementado — navegação horizontal preservada |
| Busca de comando "Ctrl K" | Não implementada — não existe no produto |
| Avatares no topo | Não implementados — não há equipe online |
| Legenda fixa no rodapé | Não implementada — rodapé mantém os controles atuais |
| Linhas de 42 px | Mantidos os 28 px do produto (altura fixa) |
| Barras com preenchimento sólido + contorno | Mantido o modelo do produto (base sólida + progresso verde), conforme plano |

## 4. Medições objetivas

| Medida | Antes | Depois | Meta |
|---|---|---|---|
| app-bar | 66 px | 51 px | 48–54 ✓ |
| command-bar | 125 px | 109 px | reduzir ✓ |
| barra da grade | ~44 px (nominal) | 43 px | alinhada ✓ |
| alinhamento barra→Gantt | 1 px | 0 px | ±1 ✓ |
| rodapé (680×500) | 30 px | 30 px | ≤31 ✓ |
| altura da linha | 28 px | 28 px | 28 ✓ |

## 5. Testes executados

- `bun run typecheck` — limpo
- `bun test` — 512 pass, 3 skip, 0 fail
- `bun run build` — OK
- `bun run test:e2e` — **73/73 pass** (inclui shell, ribbon, appearance, tasksheet, wbs, gantt, visual-gantt, print, a11y, assignments, columns, celledit, link-paths, critical, progress, baselines, tracking, details, inspector, timeline, team, resources, views, filters, shortcuts, focus, portfolio, auth, admin, mcp-ui, import, export, journey, sharing, perf, zoom)
- `git diff --check` — limpo

## 6. Snapshots visuais

Os 12 snapshots de `visual-gantt` foram regenerados após revisão individual (antigo via git vs novo). Diferenças aprovadas: cores semânticas (verde → teal), grade mais discreta, navy mais profundo no escuro. Geometria, posições, rótulos e conteúdo idênticos. Nenhuma assertion enfraquecida.

## 7. Contraste

Todos os pares de texto aprovados (≥4,5:1): texto 16:1, secundário 5,7:1, sutil 4,9:1, acento 6,1:1 (claro) / 8,5:1 (escuro), botão 6,1:1 / 8,5:1. Cores semânticas ≥3:1. As divisórias (`--border-strong`) são separadores de área, não limites interativos (inputs não usam borda; o limite interativo é o anel de foco, de alto contraste) — valores conforme a tabela do plano.

## 8. Pendências

- Revisão humana das capturas antes/depois antes de qualquer commit.
- Arquivar a change após a revisão (`/opsx-archive`).
