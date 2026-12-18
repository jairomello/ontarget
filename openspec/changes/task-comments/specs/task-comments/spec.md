# Spec Delta

## Purpose

Define comentários em tarefas: criação, listagem paginada, respostas em thread, likes por usuário, edição e exclusão — com autoria e data-hora em cada comentário.

## ADDED Requirements

### Requirement: Criação de comentário
O sistema SHALL permitir que qualquer usuário autenticado com acesso ao projeto crie um comentário em uma tarefa, informando o texto do corpo. O comentário SHALL registrar automaticamente o autor e a data-hora de criação.

#### Scenario: Comentário criado
- **WHEN** o usuário envia um comentário com texto válido em uma tarefa
- **THEN** o comentário é criado com autor, data-hora e corpo, e aparece na lista de comentários da tarefa

#### Scenario: Corpo vazio recusado
- **WHEN** o usuário tenta enviar um comentário com corpo vazio ou só espaços
- **THEN** o sistema recusa com erro de validação e nenhum comentário é criado

#### Scenario: Limite de caracteres
- **WHEN** o usuário envia um comentário com mais de 2000 caracteres
- **THEN** o sistema recusa com erro indicando o limite

### Requirement: Listagem de comentários
O sistema SHALL listar os comentários de uma tarefa em threads de 2 níveis: comentários raiz (mais recentes primeiro) e suas respostas (ordem cronológica), com paginação de 20 threads por página.

#### Scenario: Lista paginada
- **WHEN** o usuário abre os comentários de uma tarefa com mais de 20 threads
- **THEN** as 20 threads mais recentes são exibidas e há como carregar as demais

#### Scenario: Respostas sob demanda
- **WHEN** o usuário expande uma thread com respostas
- **THEN** as respostas são carregadas em ordem cronológica

#### Scenario: Autoria e data-hora visíveis
- **WHEN** um comentário é exibido
- **THEN** o nome do autor e a data-hora (relativa ou absoluta) aparecem junto ao corpo

### Requirement: Resposta a comentário
O sistema SHALL permitir responder a um comentário raiz, criando uma resposta vinculada a ele. Respostas a respostas SHALL ser achatadas para a raiz da thread.

#### Scenario: Resposta criada
- **WHEN** o usuário responde a um comentário raiz
- **THEN** a resposta aparece na thread, em ordem cronológica, com autor e data-hora

#### Scenario: Resposta a resposta
- **WHEN** o usuário responde a uma resposta
- **THEN** a resposta é vinculada à raiz da thread (não à resposta intermediária)

### Requirement: Curtir e descurtir comentário
O sistema SHALL permitir que o usuário curta e descurta qualquer comentário, com no máximo um like por usuário por comentário. A contagem de curtidas e o estado "curtido por mim" SHALL ser exibidos.

#### Scenario: Curtir
- **WHEN** o usuário curte um comentário
- **THEN** a contagem de curtidas aumenta e o estado "curtido por mim" é ativado

#### Scenario: Descurtir
- **WHEN** o usuário descurte um comentário que havia curtido
- **THEN** a contagem diminui e o estado "curtido por mim" é desativado

#### Scenario: Like idempotente
- **WHEN** o usuário tenta curtir um comentário que já curtiu
- **THEN** o sistema mantém um único like (não duplica)

### Requirement: Edição de comentário
O sistema SHALL permitir que apenas o autor edite o corpo do próprio comentário, registrando a data-hora da edição.

#### Scenario: Autor edita
- **WHEN** o autor edita o corpo do próprio comentário
- **THEN** o corpo é atualizado e a marcação "editado" aparece

#### Scenario: Não-autor tenta editar
- **WHEN** um usuário que não é o autor tenta editar o comentário
- **THEN** o sistema recusa com 403 e o comentário permanece inalterado

### Requirement: Exclusão de comentário
O sistema SHALL permitir que o autor ou um administrador exclua um comentário. A exclusão de um comentário raiz SHALL remover suas respostas em cascata.

#### Scenario: Autor exclui
- **WHEN** o autor exclui o próprio comentário
- **THEN** o comentário é removido da lista

#### Scenario: Admin exclui comentário de outro
- **WHEN** um administrador exclui um comentário de outro usuário
- **THEN** o comentário é removido

#### Scenario: Exclusão em cascata
- **WHEN** um comentário raiz com respostas é excluído
- **THEN** todas as respostas são removidas junto

#### Scenario: Não-autor sem permissão tenta excluir
- **WHEN** um usuário que não é autor nem administrador tenta excluir o comentário
- **THEN** o sistema recusa com 403

### Requirement: Contagem de comentários na tarefa
O sistema SHALL exibir a contagem total de comentários (raízes + respostas) na seção de comentários da tarefa.

#### Scenario: Contagem atualizada
- **WHEN** um comentário ou resposta é criado ou excluído
- **THEN** a contagem total é atualizada
