# sharing Specification

## Purpose

Define o compartilhamento de projetos: dono, papéis de acesso (editor e leitor), visibilidade no portfólio e as regras que impedem que um participante altere o que não deve.

## Requirements

### Requirement: Papéis de acesso ao projeto
O sistema SHALL dar a cada projeto um dono e permitir que o dono conceda acesso a outros usuários como editor (escreve) ou leitor (somente leitura), alterando ou removendo o acesso a qualquer momento.

#### Scenario: Compartilhar como leitor
- **WHEN** o dono compartilha um projeto com um usuário como somente leitura
- **THEN** o usuário vê o projeto, mas qualquer tentativa de escrita é recusada pelo servidor com 403

#### Scenario: Compartilhar como editor
- **WHEN** o dono altera o papel de um membro para editor
- **THEN** o membro passa a editar o projeto imediatamente, sem novo login

#### Scenario: Remover o acesso
- **WHEN** o dono remove um membro
- **THEN** o projeto deixa de aparecer para ele e as rotas do projeto respondem 404

### Requirement: Portfólio do usuário
O sistema SHALL mostrar a cada usuário seus projetos e os compartilhados com ele, com filtro por escopo (meus, compartilhados comigo, todos), selo indicando o papel nos projetos alheios e ordenação padrão pela atualização mais recente.

#### Scenario: Filtro por escopo
- **WHEN** o usuário escolhe "Compartilhados comigo"
- **THEN** apenas os projetos de que não é dono aparecem, com o selo do papel

#### Scenario: Ordenação padrão
- **WHEN** o usuário abre o portfólio sem trocar a ordenação
- **THEN** os projetos mais recentemente atualizados aparecem primeiro

### Requirement: Operações restritas ao dono
O sistema SHALL reservar ao dono (ou ao administrador da plataforma) o compartilhamento e a exclusão do projeto; editores podem escrever conteúdo, mas não gerenciar acesso nem excluir o projeto.

#### Scenario: Editor tenta excluir
- **WHEN** um editor chama a exclusão do projeto
- **THEN** o servidor responde 403
