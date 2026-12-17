# Proposal

## Why

A interface atual concentra superfícies saturadas (barra de aplicação em `--accent` chapado, bordas grossas, divisórias pesadas) que competem com o conteúdo do cronograma e envelhecem a percepção do produto. O estudo **Precisão** (`docs/propostas-visuais/`) propõe uma linguagem visual mais precisa e legível — superfícies neutras, acento concentrado em marca/ação principal/foco, grade discreta e acabamento refinado nos dois temas — preservando integralmente fluxos, dados, permissões e comportamentos atuais.

## What Changes

- **Superfícies e cores** (Etapa B): nova paleta de superfícies claro/escuro com acento índigo de referência (`#5A45E6` claro / `#ACA2FF` escuro), cores semânticas de progresso, crítico e marco, e validação individual de contraste (4,5:1 texto, 3:1 limites interativos).
- **Cabeçalho e comandos** (Etapa C): barra de aplicação neutra (48–54 px em desktop), botões de comando em linha (ícone + rótulo), abas com indicação ativa também por forma, acento concentrado na marca e na ação principal; rodapé preservado.
- **Grade, seleção e barra local** (Etapa D): linhas horizontais discretas, grupos/resumos com fundo opaco e títulos fortes, seleção suave, foco de célula distinto, barra da grade compacta com "+ Nova tarefa" como ação primária.
- **Componentes visuais puros** (Etapa E): bolinhas de iniciais em células de recurso e anéis de progresso em células de percentual — apenas no ramo de leitura, preservando o texto canônico da célula.
- **Acabamento do Gantt** (Etapa F): grade de fundo mais discreta, vínculos legíveis com espessura preservada, acabamento do estilo Plano (cantos 4–5 px, brilho reduzido no escuro), progresso verde e criticidade preservados, rótulos legíveis nos limiares atuais.
- **Consistência das demais superfícies** (Etapa G): mesma linguagem em painéis, diálogos, portfólio, conta, admin e login; saída de impressão comparada antes/depois.
- **Fora de escopo**: conteúdo fictício dos SVGs, novos controles/atalhos/preferências, mudanças em `packages/`, `apps/server/`, stores, comandos, API, banco, editores, arraste, importação/exportação e motor de cálculo. Sem novas bibliotecas visuais, sem novo sistema de temas, sem SVG como fundo.

## Capabilities

### New Capabilities

(nenhuma)

### Modified Capabilities

- `ui-shell`: a linguagem visual do shell muda — topo neutro com acento concentrado, comandos compactos em linha, e a mesma linguagem visual passa a valer para todas as superfícies do produto.
- `task-sheet`: os estados visuais de linha (seleção, grupo, crítico, foco de célula) e a barra da grade mudam; células de leitura ganham adornos decorativos (iniciais de recurso, anel de progresso) sem alterar o texto canônico.
- `gantt-view`: o acabamento da grade de fundo, dos vínculos, das barras (estilo Plano) e dos rótulos muda, preservando geometria, cores semânticas e estados.

## Impact

- **Código**: `apps/web/src/styles/tokens.css`, `apps/web/src/app/Shell.module.css`, `apps/web/src/features/tasksheet/TaskSheet.module.css` (+ ramo de leitura de `TaskSheet.tsx`), `apps/web/src/features/gantt/GanttView.module.css`, e CSS local de painéis/rotas (Etapa G).
- **Sem mudanças**: `packages/`, `apps/server/`, `store/`, `schedule/`, `commands/`, API, banco, autenticação, MCP, impressão (apenas comparada).
- **Validação**: `bun run typecheck`, `bun test`, `bun run build`, `bun run test:e2e` (suítes prioritárias: shell, ribbon, appearance, tasksheet, wbs, gantt, visual-gantt, print, a11y), medições objetivas de altura de linha/alinhamento e comparação de snapshots nos dois temas.
- **Riscos**: regressões em snapshots visuais (`visual-gantt`, `print`), contraste em pares de cor, cascata dos seletores de paleta (`[data-palette][data-theme]`), larguras de coluna e limiares de rótulo.
