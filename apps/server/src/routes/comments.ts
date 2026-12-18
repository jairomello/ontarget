import { Hono, type Context } from "hono";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/index";
import * as t from "../db/schema";
import { getAuth, type AuthEnv } from "../middleware/auth";
import * as sharing from "../services/sharing";

const BODY_MAX_LENGTH = 2000;
const PAGE_SIZE = 20;

function badRequest(message: string) {
  return { error: { code: "invalid_body", message } } as const;
}

function notFound(message = "Recurso não encontrado") {
  return { error: { code: "not_found", message } } as const;
}

function forbidden(message = "Sem permissão") {
  return { error: { code: "forbidden", message } } as const;
}

/** Forma pública de um comentário: autor, corpo, curtidas e estado do viewer. */
function publicComment(
  row: t.TaskComment,
  author: { id: string; name: string } | null,
  likesCount: number,
  likedByMe: boolean,
  replyCount?: number,
  likes?: string[],
) {
  return {
    id: row.id,
    taskId: row.taskId,
    parentId: row.parentId,
    body: row.body,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    editedAt: row.editedAt,
    author: author ? { id: author.id, name: author.name } : null,
    likesCount,
    likedByMe,
    ...(replyCount !== undefined ? { replyCount } : {}),
    ...(likes !== undefined ? { likes } : {}),
  };
}

/**
 * Comentários em tarefas (specs/task-comments): threads de 2 níveis, likes
 * por usuário, autoria e data-hora. Montado sob
 * `/api/projects/:projectId/tasks/:taskId/comments`.
 */
export function commentsRoutes(getDb: () => Db) {
  const app = new Hono<AuthEnv>();

  /** Ancora a operação ao projeto/tarefa e verifica acesso do usuário. */
  const loadScope = (c: Context<AuthEnv>) => {
    const { user } = getAuth(c);
    const projectId = c.req.param("projectId") ?? "";
    const taskId = c.req.param("taskId") ?? "";
    const db = getDb();

    const role = sharing.roleOf(db, projectId, user.id, { isAdmin: user.role === "admin" });
    if (!role) return c.json(notFound("Projeto não encontrado"), 404);

    const task = db
      .select({ id: t.tasks.id })
      .from(t.tasks)
      .where(and(eq(t.tasks.id, taskId), eq(t.tasks.projectId, projectId)))
      .get();
    if (!task) return c.json(notFound("Tarefa não encontrada"), 404);

    return { user, projectId, taskId, role, db };
  };

  /** Busca os nomes dos usuários que curtiram um comentário. */
  const likesOf = (db: Db, commentId: string): string[] =>
    db
      .select({ name: t.users.name })
      .from(t.taskCommentLikes)
      .innerJoin(t.users, eq(t.taskCommentLikes.userId, t.users.id))
      .where(eq(t.taskCommentLikes.commentId, commentId))
      .all()
      .map((r) => r.name);

  /** GET / — lista raízes paginadas + summary. */
  app.get("/", (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;

    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? PAGE_SIZE) || PAGE_SIZE));
    const offset = (page - 1) * limit;

    const roots = db
      .select()
      .from(t.taskComments)
      .where(and(eq(t.taskComments.taskId, taskId), isNull(t.taskComments.parentId)))
      .orderBy(desc(t.taskComments.createdAt), desc(t.taskComments.id))
      .limit(limit)
      .offset(offset)
      .all();

    const total = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskComments)
      .where(and(eq(t.taskComments.taskId, taskId), isNull(t.taskComments.parentId)))
      .get()?.count ?? 0;

    const totalReplies = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskComments)
      .where(and(eq(t.taskComments.taskId, taskId), sql`${t.taskComments.parentId} IS NOT NULL`))
      .get()?.count ?? 0;

    const totalLikes = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskCommentLikes)
      .innerJoin(t.taskComments, eq(t.taskCommentLikes.commentId, t.taskComments.id))
      .where(eq(t.taskComments.taskId, taskId))
      .get()?.count ?? 0;

    const data = roots.map((row) => {
      const author = db
        .select({ id: t.users.id, name: t.users.name })
        .from(t.users)
        .where(eq(t.users.id, row.authorId))
        .get() ?? null;
      const likesCount = db
        .select({ count: sql<number>`count(*)` })
        .from(t.taskCommentLikes)
        .where(eq(t.taskCommentLikes.commentId, row.id))
        .get()?.count ?? 0;
      const likedByMe = Boolean(
        db
          .select({ id: t.taskCommentLikes.id })
          .from(t.taskCommentLikes)
          .where(and(eq(t.taskCommentLikes.commentId, row.id), eq(t.taskCommentLikes.userId, user.id)))
          .get(),
      );
      const replyCount = db
        .select({ count: sql<number>`count(*)` })
        .from(t.taskComments)
        .where(eq(t.taskComments.parentId, row.id))
        .get()?.count ?? 0;
      return publicComment(row, author, likesCount, likedByMe, replyCount, likesOf(db, row.id));
    });

    return c.json({
      data,
      total,
      page,
      limit,
      summary: {
        commentsCount: total + totalReplies,
        repliesCount: totalReplies,
        likesCount: totalLikes,
      },
    });
  });

  /** GET /:commentId/replies — respostas de uma raiz, ordem cronológica. */
  app.get("/:commentId/replies", (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;
    const commentId = c.req.param("commentId");

    const root = db
      .select({ id: t.taskComments.id, parentId: t.taskComments.parentId })
      .from(t.taskComments)
      .where(and(eq(t.taskComments.id, commentId), eq(t.taskComments.taskId, taskId)))
      .get();
    if (!root || root.parentId !== null) return c.json(notFound("Comentário não encontrado"), 404);

    const replies = db
      .select()
      .from(t.taskComments)
      .where(eq(t.taskComments.parentId, commentId))
      .orderBy(t.taskComments.createdAt, t.taskComments.id)
      .all();

    const data = replies.map((row) => {
      const author = db
        .select({ id: t.users.id, name: t.users.name })
        .from(t.users)
        .where(eq(t.users.id, row.authorId))
        .get() ?? null;
      const likesCount = db
        .select({ count: sql<number>`count(*)` })
        .from(t.taskCommentLikes)
        .where(eq(t.taskCommentLikes.commentId, row.id))
        .get()?.count ?? 0;
      const likedByMe = Boolean(
        db
          .select({ id: t.taskCommentLikes.id })
          .from(t.taskCommentLikes)
          .where(and(eq(t.taskCommentLikes.commentId, row.id), eq(t.taskCommentLikes.userId, user.id)))
          .get(),
      );
      return publicComment(row, author, likesCount, likedByMe, undefined, likesOf(db, row.id));
    });

    return c.json({ data });
  });

  /** POST / — cria comentário ou resposta. */
  app.post("/", async (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, projectId, taskId, db } = scope;

    const body = (await c.req.json().catch(() => null)) as {
      body?: unknown;
      parentId?: unknown;
    } | null;
    if (!body || typeof body.body !== "string") return c.json(badRequest("Informe o corpo do comentário"), 400);

    const text = body.body.trim();
    if (text === "") return c.json(badRequest("O comentário não pode ser vazio"), 400);
    if (text.length > BODY_MAX_LENGTH) {
      return c.json(badRequest(`O comentário deve ter no máximo ${BODY_MAX_LENGTH} caracteres`), 400);
    }

    let parentId: string | null = null;
    if (body.parentId !== undefined && body.parentId !== null) {
      if (typeof body.parentId !== "string") return c.json(badRequest("parentId inválido"), 400);
      const parent = db
        .select({ id: t.taskComments.id, parentId: t.taskComments.parentId })
        .from(t.taskComments)
        .where(and(eq(t.taskComments.id, body.parentId), eq(t.taskComments.taskId, taskId)))
        .get();
      if (!parent) return c.json(notFound("Comentário pai não encontrado"), 404);
      // resposta-a-resposta é achatada para a raiz
      parentId = parent.parentId ?? parent.id;
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    db.insert(t.taskComments)
      .values({
        id,
        projectId,
        taskId,
        parentId,
        authorId: user.id,
        body: text,
        createdAt: now,
        updatedAt: now,
        editedAt: null,
      })
      .run();

    const author = db
      .select({ id: t.users.id, name: t.users.name })
      .from(t.users)
      .where(eq(t.users.id, user.id))
      .get() ?? null;

    return c.json(
      { comment: publicComment({ id, projectId, taskId, parentId, authorId: user.id, body: text, createdAt: now, updatedAt: now, editedAt: null }, author, 0, false, undefined, []) },
      201,
    );
  });

  /** PATCH /:commentId — edita (só autor). */
  app.patch("/:commentId", async (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;
    const commentId = c.req.param("commentId");

    const existing = db
      .select()
      .from(t.taskComments)
      .where(and(eq(t.taskComments.id, commentId), eq(t.taskComments.taskId, taskId)))
      .get();
    if (!existing) return c.json(notFound("Comentário não encontrado"), 404);
    if (existing.authorId !== user.id) return c.json(forbidden("Apenas o autor pode editar"), 403);

    const body = (await c.req.json().catch(() => null)) as { body?: unknown } | null;
    if (!body || typeof body.body !== "string") return c.json(badRequest("Informe o corpo do comentário"), 400);

    const text = body.body.trim();
    if (text === "") return c.json(badRequest("O comentário não pode ser vazio"), 400);
    if (text.length > BODY_MAX_LENGTH) {
      return c.json(badRequest(`O comentário deve ter no máximo ${BODY_MAX_LENGTH} caracteres`), 400);
    }

    const now = Date.now();
    db.update(t.taskComments)
      .set({ body: text, updatedAt: now, editedAt: now })
      .where(eq(t.taskComments.id, commentId))
      .run();

    const author = db
      .select({ id: t.users.id, name: t.users.name })
      .from(t.users)
      .where(eq(t.users.id, existing.authorId))
      .get() ?? null;
    const likesCount = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskCommentLikes)
      .where(eq(t.taskCommentLikes.commentId, commentId))
      .get()?.count ?? 0;
    const likedByMe = Boolean(
      db
        .select({ id: t.taskCommentLikes.id })
        .from(t.taskCommentLikes)
        .where(and(eq(t.taskCommentLikes.commentId, commentId), eq(t.taskCommentLikes.userId, user.id)))
        .get(),
    );

    return c.json({
      comment: publicComment({ ...existing, body: text, updatedAt: now, editedAt: now }, author, likesCount, likedByMe, undefined, likesOf(db, commentId)),
    });
  });

  /** DELETE /:commentId — exclui (autor ou admin). */
  app.delete("/:commentId", (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;
    const commentId = c.req.param("commentId");

    const existing = db
      .select()
      .from(t.taskComments)
      .where(and(eq(t.taskComments.id, commentId), eq(t.taskComments.taskId, taskId)))
      .get();
    if (!existing) return c.json(notFound("Comentário não encontrado"), 404);

    const isAdmin = user.role === "admin";
    if (existing.authorId !== user.id && !isAdmin) {
      return c.json(forbidden("Apenas o autor ou um administrador pode excluir"), 403);
    }

    db.delete(t.taskComments).where(eq(t.taskComments.id, commentId)).run();
    return c.json({ ok: true });
  });

  /** PUT /:commentId/like — curte (idempotente). */
  app.put("/:commentId/like", (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;
    const commentId = c.req.param("commentId");

    const existing = db
      .select({ id: t.taskComments.id })
      .from(t.taskComments)
      .where(and(eq(t.taskComments.id, commentId), eq(t.taskComments.taskId, taskId)))
      .get();
    if (!existing) return c.json(notFound("Comentário não encontrado"), 404);

    db.insert(t.taskCommentLikes)
      .values({ id: crypto.randomUUID(), commentId, userId: user.id, createdAt: Date.now() })
      .onConflictDoNothing()
      .run();

    const likesCount = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskCommentLikes)
      .where(eq(t.taskCommentLikes.commentId, commentId))
      .get()?.count ?? 0;

    return c.json({ commentId, likesCount, likedByMe: true, likes: likesOf(db, commentId) });
  });

  /** DELETE /:commentId/like — descurte. */
  app.delete("/:commentId/like", (c) => {
    const scope = loadScope(c);
    if (scope instanceof Response) return scope;
    const { user, taskId, db } = scope;
    const commentId = c.req.param("commentId");

    const existing = db
      .select({ id: t.taskComments.id })
      .from(t.taskComments)
      .where(and(eq(t.taskComments.id, commentId), eq(t.taskComments.taskId, taskId)))
      .get();
    if (!existing) return c.json(notFound("Comentário não encontrado"), 404);

    db.delete(t.taskCommentLikes)
      .where(and(eq(t.taskCommentLikes.commentId, commentId), eq(t.taskCommentLikes.userId, user.id)))
      .run();

    const likesCount = db
      .select({ count: sql<number>`count(*)` })
      .from(t.taskCommentLikes)
      .where(eq(t.taskCommentLikes.commentId, commentId))
      .get()?.count ?? 0;

    return c.json({ commentId, likesCount, likedByMe: false, likes: likesOf(db, commentId) });
  });

  return app;
}
