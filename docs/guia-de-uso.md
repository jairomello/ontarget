# Guia de uso do ontarget

Aplicação local de planejamento de projetos com experiência inspirada no
MS Project 2010 (Bun + SQLite + React). Documentos de referência:

- [atalhos.md](atalhos.md) — todos os atalhos de teclado (gerados do keymap)
- [importacao.md](importacao.md) — importação/exportação de dados
- `PRD.md`, `Design.md`, `architecture.md` — requisitos, design e arquitetura

## Acesso e conta

- **Entrar**: a tela de login não cria conta — **acesso somente por convite**.
  Um administrador convida em **Administração → usuários** (a senha temporária
  aparece uma única vez); para provisionar a primeira conta de uma instalação
  nova, pare o app e rode `bun run auth:create <e-mail> <nome> [--member]`.
- **Menu de perfil** (canto direito da barra): mostra foto (ou iniciais),
  nome e e-mail, e leva a **Conta e preferências** e **Chaves de API (MCP)**;
  `Esc` fecha e as setas percorrem as ações. O mesmo menu tem troca rápida de
  tema e paleta.
- **Conta** (`/conta`): troca a foto (com recorte antes do envio), o nome de
  exibição, a senha (a atual é exigida e as outras sessões são encerradas),
  a aparência e as conexões MCP. E-mail é somente leitura.
- **Administração** (`/admin`, só administradores): console com seções de
  usuários (convites, papéis e reset de senha), permissões, tenants,
  autenticação, IA, MCP, integrações e observabilidade. As entradas ficam na
  tela **Projetos** e no menu de perfil; a senha temporária de convite/reset
  é exibida uma única vez.
- **Redefinir a senha sem e-mail**: pare o app e rode
  `bun run auth:reset` (lista as contas) e `bun run auth:reset <e-mail>` para
  gerar uma nova senha — o valor é impresso uma única vez.
- **Chaves de API (MCP)**: crie com um nome, copie o valor (`ont_…`) na hora —
  ele não é exibido de novo — e revogue quando não precisar mais.

## Portfólio

Na tela inicial você cria (Vazio, Entrega de software, Planejamento de obras,
Marketing ou importando um arquivo), abre, duplica, arquiva e exclui
projetos; busca e ordenação mostram nome, período, % de conclusão e contagem
de tarefas. A exclusão pede confirmação com contagem e pode ser desfeita por
um toast de 10 segundos.

## Estruturando o projeto (Task Sheet)

- **Nome**: selecione a célula e digite — a digitação direta substitui o
  conteúdo; `F2` ou duplo-clique edita sem substituir; `Enter` confirma e
  desce, `Esc` cancela.
- **Hierarquia**: `Ctrl+Shift+Right`/`Ctrl+Shift+Left` recuam/promovem nível
  (o resumo é criado automaticamente); `Insert` insere tarefa e
  `Ctrl+Insert` insere subtarefa — a lista completa está em
  [atalhos.md](atalhos.md).
- **Colunas**: redimensionar, reordenar e ocultar pelo menu **Colunas**; a
  configuração fica salva por visão.
- **Vínculos**: digite o WBS do predecessor na coluna **Predecessores**
  (ou arraste no Gantt / use o formulário com `F4`).
- Tudo é salvo automaticamente — o indicador **Salvo** fica na barra de
  status; `Ctrl+Z` desfazer e `Ctrl+Y` refazer cobrem qualquer edição.

## Gantt

- Zoom: `Ctrl`+scroll centrado no ponteiro, presets na barra de status,
  `Ctrl+0` ajusta ao projeto e `Ctrl+1` à seleção.
- **Caminho crítico**: o destaque (barras e linhas críticas) vem desligado por
  padrão; ative-o na aba **Ver** da barra de comandos quando quiser exibi-lo.
- **Estilo das barras**: na aba **Formatar**, escolha entre **Plano**
  (padrão), **Relevo** (3D), **Camadas** (textura e sombra deslocada) e
  **Cartoon**; a escolha vale para o Gantt inteiro e é lembrada entre
  sessões. Todas as barras mostram o nome da tarefa (dentro quando há
  espaço, ao lado quando são estreitas).
- Barras: arraste para reagendar (tarefas automáticas perguntam antes),
  arraste as bordas para mudar duração; arraste do manipulador de uma barra
  até outra para criar vínculo.
- `F6` alterna o foco entre a Task Sheet e o Gantt — com foco no Gantt,
  `+`/`-` controlam o zoom; com foco na grade, recolhem a hierarquia.

## Recursos e equipes

Painel **Recursos**: cadastre equipes e pessoas (unidades, taxa, calendário).
Atribua pela coluna **Recursos** da grade, pelo formulário de detalhes ou
arrastando no painel **Equipe**, que também mostra superalocação e permite
reatribuir por arraste.

## Acompanhamento

- **Baselines**: painel **Baseline** salva até 11 linhas de base (ou planos
  provisórios, só datas) com escopo de projeto ou seleção.
- **Data de status**: painel **Data de status** define a referência de
  atraso/progresso e faz a atualização em lote.
- **Tracking Gantt**: visão **Controle** mostra barra fantasma, colunas de
  desvio, linha de progresso e alertas navegáveis.

## Personalização

- **Campos**: painel **Campos** cria campos personalizados (texto, número,
  data, duração, custo, sinalizador, fórmula, lista) e indicadores.
- **Filtros**: painel **Filtros** combina condições por E/OU, filtros prontos
  (em atraso, críticas…), ordenação múltipla e agrupamento com sumário —
  vale para a grade **e** o Gantt.
- **Visões**: painel **Visões** guarda colunas, filtros, layout e zoom por
  visão e mantém uma **biblioteca global** compartilhada entre projetos.

## Timeline

Começa **oculta por padrão**; ative pelo botão **Timeline** na barra de
status (ou na aba **Ver**). Faixa no topo com os itens do projeto: arraste
tarefas da grade para a Timeline ou use **Adicionar**; arraste as
extremidades para recortar o intervalo exibido no Gantt (com sincronização
opcional); personalize cor, rótulo e tipo por item; exporte em PNG ou copie
para a área de transferência.

- **Compartilhamento** (specs/sharing): o dono compartilha cada projeto pelo
  botão **Compartilhar** (no card do portfólio ou na aba **Projeto**) com
  papel **Pode editar** ou **Somente leitura**. O portfólio filtra por
  escopo (Meus e compartilhados / Só meus / Compartilhados comigo), mostra
  selo do papel nos projetos alheios e ordena pelo mais recente. Excluir e
  gerenciar o acesso são só do dono; leitores não escrevem.

- **Integrações (MCP)**: na aba **MCP** → **Conectar agente**, a URL do MCP
  daquele projeto (restrita a ele) com instruções prontas para Claude Code,
  OpenCode, Codex e config genérica. No perfil → **Conexões MCP**, a conexão
  ampla (portfólio e todos os projetos), a lista de conexões OAuth ativas e o
  botão de revogar. A autenticação é OAuth: na primeira chamada o agente abre
  o navegador para você aprovar.

## Impressão

Botão **Imprimir** abre a pré-visualização com páginas de tamanho real:
papel (A4/A3/Carta), orientação, margens, escala (ajustar à página, largura
ou fixa), seleção de visões e colunas, cabeçalho/rodapé configuráveis e
legenda. **Imprimir / Gerar PDF** usa o diálogo do navegador.

## Dados

- **Exportar JSON**: projeto completo no formato do produto (round-trip com
  a importação).
- **Exportar CSV**: exatamente as linhas e colunas visíveis da visão ativa
  (filtros, agrupamento e ordenação valem), com proteção contra fórmulas.
- **Importar**: CSV ou JSON com detecção automática, mapeamento e relatório
  de erros — ver [importacao.md](importacao.md).

## Acessibilidade

- Operação completa por teclado (grade incluída); `?` abre a tabela de
  atalhos do escopo atual.
- Tema claro/escuro/automático e paleta de cor no menu de perfil (e na página de conta), salvos na conta.
- Contraste WCAG AA, foco visível, `prefers-reduced-motion` e
  `prefers-contrast` respeitados.
