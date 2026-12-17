# Tasks

## 1. Registro da referência (Etapa A)

- [x] 1.1 Conferir `git status --short` e a revisão de referência contra o mapa do plano, mantendo os quatro SVGs intactos; verificação: diff vazio fora do esperado e SVGs sem alteração
- [x] 1.2 Subir instância de teste isolada (porta 3123, banco descartável via `scripts/e2e-reset.ts`) com projeto de teste contendo tarefas, hierarquia, recursos, dependências, marcos, progresso, baseline e linha crítica; verificação: capturas em 1680 × 1000 e 1440 × 900 nos dois temas, mais 1280 × 720 e rodapé em 680 × 500
- [x] 1.3 Medir com DevTools app-bar, command-bar, barra da grade, cabeçalhos, primeira linha, barras e rodapé (duas e três faixas de tempo, com detalhes e Timeline) e registrar desvios, erros de console e testes já falhando; verificação: tabela de medidas "antes" salva para comparação
- [x] 1.4 Registrar os comandos visíveis em cada aba e perfil, inclusive sem seleção e em projeto somente leitura; verificação: lista de paridade para a conferência final

## 2. Superfícies e cores (Etapa B)

- [x] 2.1 Atualizar os blocos de tema (`:root, [data-theme="light"]` e `[data-theme="dark"]`) de `styles/tokens.css` com as superfícies Precisão (fundo, superfície, superfície-2, texto, secundário, bordas, grupos); verificação: `bun test` (theme.test.ts) verde e capturas dos dois temas comparáveis aos SVGs
- [x] 2.2 Atualizar os blocos de paleta (`[data-palette][data-theme]`) com o acento índigo de referência e as cores semânticas de progresso, crítico e marco, sem aplicar tons índigo às demais paletas; verificação: `theme.test.ts` e `PALETTE_SWATCH` conferidos nas cinco paletas e nos dois temas
- [x] 2.3 Validar o contraste de cada par texto/fundo e limite interativo (4,5:1 texto, 3:1 limites), incluindo foco e o coral como texto crítico; verificação: tabela de contrastes aprovada e `bun test` verde
- [x] 2.4 Atualizar `docs/Design.md` §2 (fonte dos tokens) com a paleta Precisão; verificação: valores do documento conferem com `tokens.css`

## 3. Cabeçalho e comandos (Etapa C)

- [x] 3.1 Neutralizar `.appBar` em `Shell.module.css` (superfície neutra, borda inferior, marca com `--brand-gradient`) e migrar os filhos de `--accent-fg` para `--fg-default`/`--fg-muted`; verificação: e2e `shell` e `appearance` verdes e captura do topo neutro nos dois temas
- [x] 3.2 Converter `.ribbonButton` para ícone e rótulo lado a lado (min-height 32 px, raio 8 px) e ajustar `.tabActive`/`aria-pressed` com `--accent-soft` e indicação por forma, preservando `.ribbonRow` rolável e `role="group"`; verificação: e2e `ribbon` e `a11y` verdes, seis abas e grupos condicionais presentes
- [x] 3.3 Revisar hover/disabled, `.tabActive::after` e `ProfileMenu.module.css` (menu sobre a Timeline, sem recorte por overflow); verificação: e2e `shell` e `focus` verdes e menu legível sobre a Timeline nos dois temas
- [x] 3.4 Conferir o rodapé (zoom, alertas, salvamento, foco e estados pressionados) em 680 × 500; verificação: e2e `shell` verde com rodapé ≤ 31 px e textos de estado ≤ 18 px

## 4. Grade, seleção e barra local (Etapa D)

- [x] 4.1 Medir a barra da grade real (nominal 44 px contra `--toolbar-height` 43 px) e aplicar a altura proposta só depois de conferir o alinhamento com o Gantt; verificação: medidas registradas e alinhamento linha/barra com tolerância de 1 px
- [x] 4.2 Estilizar `.toolbar` e `.addButton.primary` somente no `add-task` (sem fundir com `ribbon-insert`), mantendo avisos e menu de colunas fora de qualquer recorte; verificação: e2e `tasksheet` e `columns` verdes e "+ Nova tarefa" como ação primária
- [x] 4.3 Tratar em conjunto `.row`, `.sticky`, `.selected`, `.active`, `.summary`, `.critical`, `.inactive` e `.groupRow` (seleção suave com barra lateral, grupos opacos, criticidade na faixa lateral, colunas fixas opacas); verificação: e2e `wbs`, `wbs-indicators` e `celledit` verdes com as combinações testadas
- [x] 4.4 Conferir a barra estreita (rolagem apenas no agrupamento de ações) e o divisor de 9 px com deslocamento de −2 px; verificação: e2e `details` e `inspector` verdes sem salto de layout

## 5. Componentes visuais puros (Etapa E)

- [x] 5.1 Criar `ResourceReadout` (bolinha de iniciais via `data-initials` e `::before`, projeção por taskId no pai) no ramo de leitura de `TaskSheet.tsx`, preservando `cellText` canônico; verificação: e2e `assignments` verde com `textContent` exato ("Ana Silva") e comparação de texto com e sem adorno
- [x] 5.2 Criar `PercentReadout` (anel `conic-gradient` com máscara, `@container` para ocultar em larguras estreitas) sem truncar "100%" e sem alterar largura salva; verificação: e2e `tasksheet` e `columns` verdes com 0/100% e valores ausentes
- [x] 5.3 Garantir que os adornos não aparecem no editor inline nem na impressão; verificação: e2e `celledit`, `paste` e `print` verdes e saída de impressão sem adornos

## 6. Acabamento do Gantt (Etapa F)

- [x] 6.1 Reduzir `.gridMinor`/`.gridRow` para `--border-default` e usar `.gridMajor` nas divisões principais, preservando o calendário real; verificação: e2e `gantt` e `zoom` verdes e capturas nas escalas dias, semanas e meses
- [x] 6.2 Refinar `.linkPath`/`.linkArrow path` (`--fg-muted`, espessura 1,5 px e marcador atuais) mantendo distintos os estados válido, inválido e prévia; verificação: e2e `link-paths` e `gantt-interactions` verdes
- [x] 6.3 Aplicar o acabamento do estilo Plano (cantos 4–5 px, brilho reduzido no escuro com `:not()` de estados) sem arredondar marcos, resumos, placeholders e manuais e sem overflow que recorte alças; verificação: e2e `gantt` e `visual-gantt` verdes e variantes `relief`/`layers`/`comic` distintas
- [x] 6.4 Preservar progresso (`--bar-progress`), criticidade com barra preenchida, limiares de rótulo (12 e 64 px) e posição de nomes de marcos; verificação: e2e `critical`, `progress`, `baselines` e `tracking` verdes e revisão de snapshots nos dois temas

## 7. Consistência das demais superfícies (Etapa G)

- [x] 7.1 Aplicar a linguagem com tokens em `ui/ZoomControls`, `ui/ContextMenu`, `ui/ShortcutsOverlay`, detalhes, Timeline, recursos, equipe, filtros, campos, visões, calendários, controle, importação, compartilhamento e MCP; verificação: e2e `shortcuts`, `timeline`, `team`, `resources`, `views`, `filters` e `mcp-ui` verdes
- [x] 7.2 Revisar portfólio, conta, perfil, admin e login nos dois temas, apenas em inconsistências decorrentes do tema; verificação: e2e `portfolio`, `auth`, `admin` e `appearance` verdes
- [x] 7.3 Comparar a saída de impressão antes e depois, aprovando apenas diferenças explicadas; verificação: e2e `print` verde e comparação registrada

## 8. Validação final e entrega

- [x] 8.1 Rodar `bun run typecheck`, `bun test`, `bun run build`, `bun run test:e2e` e `git diff --check` na cópia isolada; verificação: todos verdes, sem falhas novas
- [x] 8.2 Conferir a paridade de comandos por aba e perfil (lista da tarefa 1.4) e as medições objetivas (28 px entre linhas, alinhamento linha/barra ±1 px); verificação: tabela antes/depois anexada ao relatório
- [x] 8.3 Produzir o relatório final (arquivos alterados, capturas antes/depois nos dois temas, diferenças deliberadas em relação aos SVGs, testes executados, falhas anteriores e pendências), declarando qualquer mudança fora de CSS; verificação: relatório entregue com evidências

## Workflow follow-up

- Revisão humana das capturas antes/depois antes de qualquer commit.
- Arquivar a change após a revisão (`/opsx-archive`).
