# Proposal

## Why

O ontarget permite editar notas em texto livre nas tarefas, mas não oferece um espaço estruturado de discussão — usuários não conseguem comentar, perguntar ou registrar decisões em uma tarefa sem sobrescrever as notas. O azyboard já resolve isso com comentários em threads de 2 níveis (raiz + respostas), likes e autoria; replicar esse padrão no ontarget dá colaboração real sem inventar um modelo novo.

## What Changes

- **Nova tabela `task_comments`** (migração Drizzle): id, projectId, taskId, parentId (auto-referência para respostas), authorId, body, createdAt, updatedAt, editedAt. FK composta com `ON DELETE CASCADE` para task e parent.
- **Nova tabela `task_comment_likes`**: id, commentId, userId, createdAt, com `UNIQUE(commentId, userId)` — 1 like por usuário por comentário.
- **API REST** em `/api/projects/:projectId/tasks/:taskId/comments`: GET (lista raízes paginadas + summary), GET `/:commentId/replies`, POST (criar comentário/resposta), PATCH `/:commentId` (editar — só autor), DELETE `/:commentId` (excluir — autor ou admin), PUT/DELETE `/:commentId/like`.
- **Seção "Comentários" no TaskForm** (após Notas): lista de threads com autor, data-hora relativa, corpo, botões de like/responder/editar/excluir; composer com textarea e contador de caracteres; respostas carregadas sob demanda.
- **Sem menções** (`@`) — o ontarget não tem módulo de notificações, então citar não teria efeito. Corpo é texto simples.
- **Sem notificações** — fora de escopo.
- **RBAC**: qualquer usuário autenticado com acesso ao projeto pode comentar e curtir; só o autor edita; autor ou admin exclui.

## Capabilities

### New Capabilities

- `task-comments`: comentários em tarefas — criação, listagem paginada, respostas em thread, likes por usuário, edição e exclusão com autoria e data-hora.

### Modified Capabilities

(nenhuma)

## Impact

- **Código**: `apps/server/src/db/schema.ts` (2 tabelas), `apps/server/drizzle/` (migração), `apps/server/src/routes/` (novo `comments.ts`), `apps/web/src/features/details/TaskForm.tsx` (seção Comentários), `apps/web/src/lib/api.ts` (cliente), `apps/web/src/store/types.ts` (tipos).
- **Sem mudanças**: `packages/`, stores de domínio (comentários não entram no sync do projeto), MCP, impressão.
- **Validação**: `bun run typecheck`, `bun test`, `bun run build`, E2E de comentários (criar, listar, curtir, responder, editar, excluir).
