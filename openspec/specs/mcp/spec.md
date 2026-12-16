# mcp Specification

## Purpose

Define o servidor MCP do ontarget: as tools que expõem a API do produto para agentes, com o mesmo modelo de permissões da interface — e o acesso restrito ao que cada usuário pode ver e editar.

## Requirements

### Requirement: Superfície de tools espelha a API
O sistema SHALL expor como tools MCP todas as operações de produto que fazem sentido para um agente — portfólio, tarefas, vínculos, recursos, atribuições, calendários, baselines, campos personalizados, membros e recálculo do cronograma — sem exigir manipulação visual (arrastar e soltar permanece só na interface).

#### Scenario: Catálogo completo de leitura
- **WHEN** o agente lista as tools
- **THEN** encontra portfólio, projeto, tarefas (busca/lista/detalhe), vínculos, recursos, atribuições, calendários, baselines, campos personalizados, membros e o recálculo do cronograma

### Requirement: Permissões iguais às da interface
O sistema SHALL aplicar ao MCP as mesmas regras de papel da API: o que o usuário não enxerga na interface não aparece para o agente, e o que ele não edita não pode ser alterado pelo agente. Leitores recebem somente tools de leitura; donos e editores escrevem; gestões do dono (compartilhar, excluir) exigem o papel de dono.

#### Scenario: Usuário sem acesso ao projeto
- **WHEN** o agente de um usuário tenta ler um projeto alheio
- **THEN** a resposta é de não encontrado, sem vazar a existência do projeto

#### Scenario: Conexão de leitor
- **WHEN** o usuário tem papel de leitor no projeto
- **THEN** as tools de escrita não aparecem no catálogo da conexão travada no projeto

### Requirement: Conexão travada por projeto
O sistema SHALL permitir conexões MCP restritas a um único projeto, nas quais o projeto é definido pela URL do recurso e qualquer argumento de outro projeto é recusado.

#### Scenario: Argumento fora do projeto
- **WHEN** a conexão travada recebe um `projectId` diferente
- **THEN** a chamada falha com `mcp_project_locked`

### Requirement: Recálculo de consulta
O sistema SHALL oferecer uma tool de cálculo do cronograma que executa o CPM no servidor e devolve datas, floats e caminho crítico, sem alterar nenhum dado salvo.

#### Scenario: Consulta de cronograma
- **WHEN** o agente chama a recalculeção do projeto
- **THEN** recebe as datas calculadas e o caminho crítico, e o projeto permanece inalterado
