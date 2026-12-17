# Spec Delta

## ADDED Requirements

### Requirement: Acabamento da grade e seleção
A Task Sheet SHALL apresentar linhas horizontais discretas, grupos e resumos com fundo opaco e
títulos fortes, seleção suave com barra vertical na margem esquerda e foco de célula distinto,
usando a faixa lateral para criticidade e o fundo para seleção.

#### Scenario: Seleção suave com barra lateral
- **WHEN** o usuário seleciona uma linha
- **THEN** a seleção aparece como realce suave com barra vertical na margem esquerda e o foco da célula ativa é distinguível da seleção

#### Scenario: Grupos opacos
- **WHEN** a grade exibe grupos ou resumos
- **THEN** o fundo do grupo é opaco, o título tem peso forte e as colunas fixas não deixam o conteúdo rolado transparecer

#### Scenario: Criticidade sem poluição
- **WHEN** uma tarefa pertence ao caminho crítico
- **THEN** a indicação usa a faixa lateral reservada, sem colorir todas as células da linha

### Requirement: Barra da grade compacta
A Task Sheet SHALL manter a barra local compacta com "+ Nova tarefa" como ação primária em
acento, sem duplicar o comando equivalente da barra de comandos, preservando avisos e menu de
colunas em qualquer largura.

#### Scenario: Ação primária da grade
- **WHEN** o usuário observa a barra da grade
- **THEN** "+ Nova tarefa" é a ação primária com destaque de acento e não há duplicação do comando da barra de comandos

#### Scenario: Largura estreita
- **WHEN** o painel da grade é estreitado
- **THEN** avisos e menu de colunas permanecem visíveis, com rolagem apenas no agrupamento de ações

### Requirement: Adornos de leitura em células
A Task Sheet SHALL exibir adornos decorativos apenas no ramo de leitura das células de recurso e
de percentual — bolinha de iniciais para associação inequívoca de uma pessoa e anel de
progresso para percentuais — preservando o texto canônico da célula.

#### Scenario: Recurso com uma pessoa
- **WHEN** a célula de recurso tem exatamente uma pessoa associada
- **THEN** uma bolinha com as iniciais aparece ao lado do nome e o texto da célula continua sendo exatamente o nome

#### Scenario: Várias pessoas ou nenhuma
- **WHEN** a célula de recurso tem várias pessoas ou nenhuma
- **THEN** a lista completa é preservada sem bolinha de pessoa principal, e o vazio permanece vazio

#### Scenario: Anel de progresso
- **WHEN** a célula de percentual tem valor entre 0 e 100
- **THEN** um anel decorativo pode aparecer sem truncar o texto do percentual, inclusive "100%"

#### Scenario: Fora da edição e da impressão
- **WHEN** a célula está em modo de edição ou na saída de impressão
- **THEN** os adornos não aparecem e o conteúdo textual é o único exibido
