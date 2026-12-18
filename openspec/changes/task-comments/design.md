# Design

## Context

Ver `proposal.md` — Why. O estado atual que molda a abordagem:

- O ontarget usa Drizzle ORM + SQLite (`apps/server/src/db/schema.ts`), com migrações SQL em `apps/server/drizzle/`. O sync do projeto (`POST /api/projects/:id/sync`) sincroniza tarefas, recursos, atribuições e baselines — comentários **não** entram nesse fluxo (são dados de colaboração, não de planejamento).
- O `TaskForm.tsx` tem 6 seções (Geral, Datas, Agendamento, Recursos, Inspetor, Notas) com accordion. A seção "Comentários" entra após "Notas".
- O azyboard (referência) usa threads de 2 níveis com `parent_id` auto-referencial, likes com `UNIQUE(comment_id, user_id)`, e paginação de 3 raízes por página. O ontarget adapta para single-tenant, sem menções e sem notificações.
- O `api.ts` tem um cliente HTTP genérico (`request<T>`) com `jsonInit`. O `domainStore` (zustand) gerencia tarefas — comentários ficam em estado local do componente (não no store global).

## Goals / Non-Goals

**Goals:**

- Comentários em tarefas com threads de 2 níveis, likes, autoria e data-hora.
- Seção "Comentários" no TaskForm, após Notas, com composer e lista.
- API REST completa com RBAC (autor edita, autor/admin exclui).
- Migração Drizzle com FKs em cascata.

**Non-Goals:**

- Menções (`@`) e notificações — o ontarget não tem módulo de notificações.
- Edição de comentários por administradores (só o autor edita).
- Comentários em entidades além de tarefas (projetos, recursos).
- Sincronização de comentários via `POST /api/projects/:id/sync`.
- Rich text / markdown — corpo é texto simples.

## Decisions

1. **Threads de 2 níveis com `parent_id` auto-referencial.** Comentários raiz têm `parent_id = NULL`; respostas apontam para a raiz. Responder a uma resposta é achatado para a raiz (`rootParentId = parent.parent_id ?? parent.id`). Alternativa descartada: threads ilimitadas — complexidade de UI sem benefício para o caso de uso.

2. **Likes com `UNIQUE(comment_id, user_id)`.** Garante 1 like por usuário por comentário. `PUT` para curtir (INSERT ON CONFLICT DO NOTHING), `DELETE` para descurtir. `likedByMe` calculado por viewer na listagem.

3. **Paginação de 20 threads por página.** Raízes ordenadas por `created_at DESC`; respostas por `created_at ASC`. Respostas carregadas sob demanda ao expandir a thread. Alternativa descartada: carregar tudo de uma vez — tarefas com muitas threads ficariam lentas.

4. **Corpo texto simples, limite 2000 caracteres.** Sem tokens de menção, sem HTML. Validação no backend (Zod-like manual, seguindo o padrão do ontarget) e no frontend (contador). Alternativa descartada: markdown — complexidade de sanitização sem necessidade.

5. **RBAC simples.** Qualquer usuário autenticado com acesso ao projeto comenta e curte. Só o autor edita. Autor ou admin exclui. Sem estado "arquivado" (ontarget não tem).

6. **Estado local no componente, não no store global.** Comentários são carregados sob demanda quando a seção é expandida. Não entram no `domainStore` nem no sync. Alternativa descartada: store global — comentários não são dados de planejamento e não precisam de undo/redo.

7. **Migração Drizzle com FKs em cascata.** `task_comments` referencia `tasks(id)` com `ON DELETE CASCADE`; `parent_id` auto-referencia `task_comments(id)` com `ON DELETE CASCADE`; `task_comment_likes` referencia `task_comments(id)` com `ON DELETE CASCADE`. Excluir tarefa remove comentários; excluir comentário raiz remove respostas e likes.

## Risks / Trade-offs

- [Tarefa com muitas threads fica lenta] → Paginação de 20 threads; respostas sob demanda.
- [Likes otimistas divergem do servidor] → Reverter em erro (padrão do azyboard).
- [Comentários não sincronizam entre abas] → Aceitável para colaboração assíncrona; refresh manual.
- [Sem menções limita descoberta] → Decisão consciente: sem módulo de notificações, menções não teriam efeito.

## Migration Plan

1. Migração Drizzle cria `task_comments` e `task_comment_likes`.
2. Deploy normal (build + container). Sem dados existentes para migrar.
3. Rollback: reverter commit; migração é aditiva (não altera tabelas existentes).

## Open Questions

(nenhuma — o modelo do azyboard é a referência e as adaptações estão definidas)
