# Tasks

## 1. Migração e schema

- [x] 1.1 Adicionar tabelas `task_comments` e `task_comment_likes` ao schema Drizzle (`apps/server/src/db/schema.ts`) com FKs em cascata e `UNIQUE(comment_id, user_id)` nos likes; verificação: `bun run typecheck` limpo e migração gerada em `apps/server/drizzle/`
- [x] 1.2 Gerar e aplicar a migração SQL; verificação: `bun test` verde e tabelas existem no banco de teste

## 2. API de comentários

- [x] 2.1 Criar `apps/server/src/routes/comments.ts` com GET (lista raízes paginadas + summary), GET `/:commentId/replies`, POST (criar comentário/resposta), PATCH `/:commentId` (editar — só autor), DELETE `/:commentId` (excluir — autor ou admin), PUT/DELETE `/:commentId/like`; verificação: `bun test` com testes de contrato para cada endpoint
- [x] 2.2 Montar as rotas em `apps/server/src/app.ts` sob `/api/projects/:projectId/tasks/:taskId/comments` com `authMiddleware`; verificação: rotas respondem 401 sem sessão e 200 com sessão
- [x] 2.3 Implementar validação de corpo (não vazio, máx. 2000 caracteres) e RBAC (autor edita, autor/admin exclui); verificação: testes de 403 para não-autor e 400 para corpo inválido

## 3. Seção de comentários no TaskForm

- [x] 3.1 Adicionar tipos `TaskComment` e `CommentSummary` em `apps/web/src/store/types.ts` e cliente de API em `apps/web/src/lib/api.ts` (listComments, listReplies, createComment, updateComment, deleteComment, likeComment, unlikeComment); verificação: `bun run typecheck` limpo
- [x] 3.2 Criar componente `CommentsSection` em `apps/web/src/features/details/CommentsSection.tsx` com lista de threads (autor, data-hora relativa, corpo, like/responder/editar/excluir), composer com textarea e contador, e respostas sob demanda; verificação: `bun test` com testes de componente
- [x] 3.3 Integrar `CommentsSection` no `TaskForm.tsx` após a seção Notas, com accordion (mesmo padrão das demais seções); verificação: screenshot confirma seção presente e colapsável

## 4. Testes E2E

- [x] 4.1 Criar `e2e/comments.e2e.ts` cobrindo: criar comentário, listar, curtir/descurtir, responder, editar (autor), excluir (autor e admin), e validação de corpo vazio; verificação: `bun run test:e2e` verde
- [x] 4.2 Rodar `bun run typecheck`, `bun test`, `bun run build` e `bun run test:e2e` completos; verificação: todos verdes, sem falhas novas

## Workflow follow-up

- Revisão humana antes de qualquer commit.
- Arquivar a change após a revisão (`/opsx-archive`).
