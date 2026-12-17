# Spec Delta

## ADDED Requirements

### Requirement: Linguagem visual Precisão
O sistema SHALL adotar a linguagem visual do modelo Precisão em todas as superfícies: superfícies
neutras, divisórias discretas, raios moderados e acento concentrado em marca, ação principal,
foco e estados ativos — nunca em grandes blocos de fundo.

#### Scenario: Topo neutro
- **WHEN** o usuário abre qualquer tela autenticada
- **THEN** a barra de aplicação usa superfície neutra (não saturada) e o acento aparece apenas na marca, na ação principal, no foco e nos estados ativos

#### Scenario: Acento concentrado
- **WHEN** a tela é exibida no tema claro ou no escuro
- **THEN** a cor de acento se concentra em marca, ação principal, seleção e linha de hoje, e as demais superfícies permanecem neutras

#### Scenario: Consistência entre superfícies
- **WHEN** o usuário navega entre portfólio, projeto, conta, administração e login
- **THEN** todas as superfícies seguem a mesma linguagem visual de superfícies, bordas, raios e tipografia nos dois temas

#### Scenario: Impressão preservada
- **WHEN** o usuário imprime um projeto após a modernização
- **THEN** a saída de impressão permanece equivalente à anterior, sem herdar alterações visuais da tela

### Requirement: Paleta de superfícies e cores semânticas
O sistema SHALL usar a paleta de superfícies do modelo Precisão — claro: fundo `#F3F4FB`,
superfície `#FFFFFF`, texto `#1B2039`, secundário `#5E6681`, linha `#E6E8F1`, acento `#5A45E6`;
escuro: fundo `#0D0F1A`, superfície `#151725`, texto `#F2F2FF`, secundário `#A6ABC4`, linha
`#2C3044`, acento `#ACA2FF` — com progresso, crítico e marco em cores semânticas próprias.

#### Scenario: Temas comparáveis às referências
- **WHEN** os dois temas são comparados às referências Precisão clara e escura
- **THEN** fundo, superfície, texto, bordas e acento correspondem aos papéis definidos para cada tema

#### Scenario: Contraste validado
- **WHEN** qualquer par de cor da paleta é usado em texto, ícone, foco ou limite interativo
- **THEN** o contraste atinge no mínimo 4,5:1 para texto comum e 3:1 para limites interativos relevantes

#### Scenario: Cores semânticas preservadas
- **WHEN** progresso, caminho crítico e marcos são exibidos nos dois temas
- **THEN** cada um mantém sua cor semântica (progresso verde, crítico vermelho/rosa, marco âmbar) distinguível das demais

### Requirement: Barra de comandos compacta
O sistema SHALL apresentar os comandos da barra em formato compacto, com ícone e rótulo lado a
lado em uma linha de ações por aba, preservando as seis abas, os grupos condicionais e a
rolagem horizontal da faixa de comandos.

#### Scenario: Ações em linha
- **WHEN** o usuário observa a barra de comandos de um projeto
- **THEN** cada comando aparece como ícone e rótulo lado a lado, sem reduzir a quantidade de comandos disponíveis

#### Scenario: Aba ativa indicada por forma
- **WHEN** uma aba de comandos está ativa
- **THEN** ela é indicada também por forma, além da cor, e o nome acessível de cada grupo permanece disponível

#### Scenario: Rolagem preservada
- **WHEN** a janela é estreitada até a faixa de comandos não caber
- **THEN** a faixa mantém rolagem horizontal sem cortar comandos

### Requirement: Rodapé de status compacto
O sistema SHALL manter o rodapé de status com no máximo 31 px de altura em janelas estreitas,
preservando zoom, alertas, estado de salvamento, foco e estados pressionados.

#### Scenario: Janela estreita
- **WHEN** a janela é redimensionada para 680 × 500
- **THEN** o rodapé permanece com até 31 px, os textos de estado cabem em até 18 px de altura e os títulos não são truncados
