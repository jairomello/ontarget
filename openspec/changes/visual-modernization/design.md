# Design

## Context

Ver `proposal.md` — Why. O estado atual que molda a abordagem:

- `apps/web/src/styles/tokens.css` define superfícies em `:root, [data-theme="light"]` e
  `[data-theme="dark"]`, e identidade em seletores compostos `[data-palette="…"][data-theme="…"]`
  (maior especificidade). O `theme.test.ts` valida contraste de `--accent`/`--accent-fg` por paleta.
- `app/Shell.module.css` usa `background: var(--accent)` na `.appBar` (superfície saturada) com
  filhos em `--accent-fg`; os tokens `--app-bar-bg`/`--brand-bar` existem mas não são usados ali.
- `features/tasksheet/TaskSheet.module.css` tem várias regras que escrevem `box-shadow` em
  `.row`/`.selected`/`.active` (podem apagar indicações umas das outras); `--toolbar-height`
  vale 43 px enquanto a soma nominal da barra é 44 px (botão 26 + padding 16 + borda 2).
- `features/gantt/GanttView.module.css` concentra grade, vínculos, barras e rótulos; a cascata
  escura fica no fim do arquivo e as variantes `relief`/`layers`/`comic` dependem da precedência.
- `e2e/assignments.e2e.ts` exige que o `textContent` da célula de recurso seja exatamente o
  nome (ex.: "Ana Silva") — qualquer span de letras alteraria o texto.
- As referências visuais são os SVGs `precisao-claro.svg`/`precisao-escuro.svg` (1680 × 1000,
  fonte Noto Sans, gradiente de marca `#5A45E6 → #A23BEE`), com o comparador `index.html`.

## Goals / Non-Goals

**Goals:**

- Traduzir o modelo Precisão em tokens e CSS Modules, com qualidade visual comparável às
  referências nos dois temas, começando pela tela de cronograma.
- Preservar integralmente fluxos, dados, permissões, atalhos, geometria do Gantt e texto
  canônico das células.
- Entregar mudanças locais revisáveis com capturas antes/depois e suíte verde.

**Non-Goals:**

- Qualquer mudança fora de CSS e de componentes visuais puros de leitura (ver fronteira no plano).
- Novos controles, atalhos, preferências, bibliotecas visuais ou sistema de temas.
- Reproduzir o conteúdo fictício dos SVGs (busca de comando, avatares no topo, legenda fixa,
  trilho vertical de ícones, equipe online, escala fixa).
- Alterar `packages/`, `apps/server/`, `store/`, `schedule/`, `commands/`, API, banco,
  editores, arraste, importação/exportação, impressão (apenas comparada) ou snapshots em massa.

## Decisions

1. **Tokens primeiro, em duas camadas (Etapa B).** Superfícies/texto/bordas mudam nos blocos de
   tema (`:root, [data-theme="light"]` e `[data-theme="dark"]`); identidade (acento, barras,
   gradiente de marca) muda nos blocos de paleta. Editar só `:root` deixa a aparência pela
   metade por causa da especificidade dos seletores compostos. Os valores do plano são direção
   visual: cada par texto/fundo é validado individualmente (4,5:1 texto, 3:1 limites) e os pares
   `--accent`/`--accent-fg` já validados são mantidos quando possível. Alternativa descartada:
   criar um segundo arquivo de tokens ou um tema "Precisão" paralelo — violaria "não criar outro
   sistema de temas".

2. **Topo neutro com acento concentrado (Etapa C).** `.appBar` passa a `var(--bg-surface)` com
   `border-bottom: 1px solid var(--border-default)`; a marca mantém `--brand-gradient`; botões
   de comando viram `flex-direction: row` (ícone + rótulo, `min-height: 32px`); aba ativa usa
   `--accent-soft` + indicação por forma (`.tabActive::after`). Como os filhos hoje usam
   `--accent-fg` sobre fundo saturado, a troca exige migrar esses filhos para
   `--fg-default`/`--fg-muted` — mudar só o fundo faria os controles desaparecerem. A rolagem
   horizontal de `.ribbonRow` e o `role="group"` com `aria-label` dos grupos são preservados;
   o título redundante do grupo pode ter peso reduzido, mas o nome acessível permanece.

3. **Barra da grade com altura medida, não presumida (Etapa D).** `--toolbar-height` (43 px) é
   contrato de alinhamento com o Gantt (`padding-top` do gráfico). A altura proposta só é aplicada
   depois de medir a barra real (nominal 44 px) e conferir avisos, zoom e largura estreita. A
   classe `.primary` é acrescentada somente ao botão `add-task` (não ao `ribbon-insert`, que tem
   caminho de execução distinto). Seleção usa `color-mix(in srgb, var(--accent) 12%, var(--bg-surface))`
   e as colunas fixas recebem fundo opaco. Como várias regras competem em `box-shadow`, as
   combinações `.row`/`.sticky`/`.selected`/`.active`/`.summary`/`.critical`/`.inactive`/
   `.groupRow` são tratadas em conjunto, reservando a faixa lateral para criticidade e o fundo
   para seleção.

4. **Adornos de leitura com pseudo-elemento e consulta de contêiner (Etapa E).** `ResourceReadout`
   e `PercentReadout` são componentes puros (sem hooks) no ramo de leitura de `TaskSheet.tsx`.
   As iniciais entram via `data-initials` + `::before` porque um span com letras mudaria o
   `textContent` exigido pelo E2E. A pessoa é obtida de uma projeção somente-leitura por
   `taskId` calculada no componente pai quando as atribuições mudam — sem busca por célula, sem
   divisão de nomes por vírgula, sem API, sem store novo. `@container` esconde a bolinha/anel
   quando não há espaço (larguras de coluna 130 px e 56 px não mudam). `cellText` continua
   canônico; os adornos não entram no editor inline nem na impressão.

5. **Acabamento do Gantt restrito a `GanttView.module.css` (Etapa F).** Grade:
   `.gridMinor`/`.gridRow` em `--border-default`, `.gridMajor` em `--border-strong`. Vínculos:
   `.linkPath`/`.linkArrow path` em `--fg-muted`, mantendo 1,5 px e o marcador. Estilo Plano:
   `[data-gantt-style="flat"] .task:not(.manual)` com `border-radius: 4px` e, no escuro, brilho
   `inset` restrito por `:not(.inactive):not(.placeholder):not(.overallocated):not(.linkTarget):not(.linkInvalid):not(.dragging)`
   para não competir com hover/foco/arraste. Progresso usa `--bar-progress` (mudar só
   `--bar-task-progress` não resolve). A cascata escura no fim do arquivo e as variantes
   `relief`/`layers`/`comic` são conferidas para que uma regra genérica não destrua a distinção.
   Limiares de rótulo (12 e 64 px) e posição de nomes de marcos são preservados.

6. **Demais superfícies por reutilização de tokens (Etapa G).** Após validar o cronograma, a
   mesma linguagem é aplicada com CSS local, priorizando `ui/ZoomControls`, `ui/ContextMenu`,
   `ui/ShortcutsOverlay`, detalhes, Timeline, recursos, equipe, filtros, campos, visões,
   calendários, controle, importação, compartilhamento e MCP; depois portfólio, conta, perfil,
   admin e login nos dois temas. Impressão é comparada antes/depois porque tokens globais podem
   alcançá-la.

## Risks / Trade-offs

- [Snapshots `visual-gantt` e `print` mudam] → revisar cada diferença de imagem nos dois temas e
  aprovar apenas diferenças explicadas; não regenerar em massa nem enfraquecer assertions.
- [Contraste dos novos pares de cor] → validar cada par individualmente (4,5:1/3:1); não usar o
  coral decorativo como texto crítico sem conferir; manter `--accent`/`--accent-fg` já validados.
- [Especificidade das paletas deixa parte da aparência inalterada] → alterar blocos de tema e de
  paleta juntos e conferir `PALETTE_SWATCH`, consumidores e `theme.test.ts` se o índigo mudar.
- [Altura da barra da grade (43 vs 44 px) desalinha o Gantt] → medir antes de aplicar; se faltar
  espaço, reduzir espaçamento e permitir rolagem só no agrupamento de ações.
- [`textContent` das células quebra E2E] → iniciais via pseudo-elemento; comparar texto com e
  sem adornos em copiar/colar, exportação e leitura por teclado.
- [Cascata escura do Gantt destrói estilos alternativos] → conferir `relief`/`layers`/`comic` e
  estados de hover/foco/arraste no painel de estilos computados; restringir seletores em vez de
  empilhar regras genéricas.
- [Tokens globais vazam para a impressão] → comparar a saída de impressão antes e depois.
- [Divergências de medidas pré-existentes] → documentar e não alterar algoritmos de rolagem,
  escala ou virtualização para "corrigir" desenhos.

## Migration Plan

Sem migração de dados: mudança restrita a CSS e componentes visuais puros. Validação local com
`bun run typecheck`, `bun test`, `bun run build`, `bun run test:e2e` (cópia de testes isolada,
porta 3123, banco descartável — nunca a sessão do usuário na 3100 nem base real) e
`git diff --check`. Rollback = reverter o commit; nenhum dado persistido é afetado.

## Open Questions

(nenhuma — o plano `docs/propostas-visuais/plano-precisao.md` é prescritivo e as divergências
possíveis têm regra de decisão: prevalecem recursos, dados, permissões e comportamentos atuais)
