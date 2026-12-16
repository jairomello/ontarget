import { Hono, type Context } from "hono";
import type { Db } from "../db/index";
import { getAuth, type AuthEnv } from "../middleware/auth";
import { getUserByEmail } from "../services/accounts";
import * as svc from "../services/projects";
import * as sharing from "../services/sharing";
import {
  createSnapshot,
  maybeSnapshot,
  openProjectSafe,
  recoverFromSnapshot,
} from "../services/snapshot";
import { applySync, SyncError, type SyncBatch } from "../services/sync";
import { importProjectData, type ImportPayload } from "../services/import";

function badRequest(message: string) {
  return { error: { code: "invalid_body", message } } as const;
}

function notFound() {
  return { error: { code: "not_found", message: "Projeto não encontrado" } } as const;
}

/**
 * API de projetos (specs/portfolio).
 * Recebe uma fábrica de `Db` para que os testes usem um banco próprio.
 */
export function projectsRoutes(getDb: () => Db) {
  const app = new Hono<AuthEnv>();

  /** Papel efetivo do usuário logado sobre o projeto (specs/sharing). */
  const roleOfProject = (c: Context<AuthEnv>, id: string): sharing.ProjectRole | null => {
    const { user } = getAuth(c);
    return sharing.roleOf(getDb(), id, user.id, { isAdmin: user.role === "admin" });
  };

  /**
   * Guarda de acesso: projeto alheio vira 404 (não vaza existência),
   * leitor não escreve (403) e operações destrutivas exigem o dono.
   */
  const guard = (
    c: Context<AuthEnv>,
    id: string,
    need: "read" | "write" | "owner",
  ): Response | null => {
    const role = roleOfProject(c, id);
    if (!role) return c.json(notFound(), 404);
    if (need === "write" && !sharing.canWrite(role)) {
      return c.json(
        { error: { code: "forbidden", message: "Projeto em modo somente leitura para você" } },
        403,
      );
    }
    if (need === "owner" && role !== "owner") {
      return c.json(
        { error: { code: "forbidden", message: "Apenas o dono do projeto pode fazer isso" } },
        403,
      );
    }
    return null;
  };

  /** Lista o portfólio; `?archived=true` devolve os arquivados. */
  app.get("/", (c) => {
    const { user } = getAuth(c);
    const archived = c.req.query("archived") === "true";
    const scopeParam = c.req.query("scope");
    const scope =
      scopeParam === "mine" || scopeParam === "shared" ? scopeParam : ("all" as const);
    return c.json({
      projects: svc.listProjects(getDb(), {
        archived,
        userId: user.id,
        isAdmin: user.role === "admin",
        scope,
      }),
    });
  });

  /** Cria um projeto (com calendário padrão e tarefas do template). */
  app.post("/", async (c) => {
    const { user } = getAuth(c);
    const body = (await c.req.json().catch(() => null)) as {
      name?: string;
      color?: string;
      start?: number;
      templateKey?: string;
    } | null;

    if (!body || typeof body.name !== "string" || body.name.trim() === "") {
      return c.json(badRequest("Informe um nome para o projeto"), 400);
    }

    const created = svc.createProject(getDb(), {
      name: body.name.trim(),
      color: body.color,
      start: body.start ?? null,
      templateKey: body.templateKey ?? null,
      ownerId: user.id,
    });

    return c.json({ project: created.project, summary: created.summary }, 201);
  });

  /** Abre um projeto (aggregate); sinaliza dados corrompidos com os snapshots. */
  app.get("/:id", (c) => {
    const id = c.req.param("id");
    const denied = guard(c, id, "read");
    if (denied) return denied;
    if (!svc.getProjectRow(getDb(), id)) return c.json(notFound(), 404);

    const opened = openProjectSafe(getDb(), id);
    if (!opened.ok) {
      return c.json(
        {
          error: {
            code: "project_corrupt",
            message: opened.reason,
            snapshots: opened.snapshots,
          },
        },
        409,
      );
    }

    const found = svc.getProjectDetail(getDb(), id);
    if (!found) return c.json(notFound(), 404);
    return c.json({ ...found, myRole: roleOfProject(c, id) });
  });

  /** Altera metadados (inclusive arquivar/desarquivar via `archived`). */
  app.patch("/:id", async (c) => {
    const denied = guard(c, c.req.param("id"), "write");
    if (denied) return denied;

    const body = (await c.req.json().catch(() => null)) as svc.UpdateProjectInput | null;
    if (!body || typeof body !== "object") {
      return c.json(badRequest("Corpo ausente ou inválido"), 400);
    }

    const updated = svc.updateProject(getDb(), c.req.param("id"), body);
    if (!updated) return c.json(notFound(), 404);
    return c.json(updated);
  });

  /** Arquiva ou desarquiva. */
  app.post("/:id/archive", async (c) => {
    const denied = guard(c, c.req.param("id"), "write");
    if (denied) return denied;

    const body = (await c.req.json().catch(() => null)) as { archived?: boolean } | null;
    if (!body || typeof body.archived !== "boolean") {
      return c.json(badRequest("Informe `archived` como booleano"), 400);
    }

    const updated = svc.updateProject(getDb(), c.req.param("id"), {
      archived: body.archived,
    });
    if (!updated) return c.json(notFound(), 404);
    return c.json(updated);
  });

  /** Duplica o projeto com todos os dados (a cópia pertence a quem duplica). */
  app.post("/:id/duplicate", (c) => {
    const denied = guard(c, c.req.param("id"), "write");
    if (denied) return denied;

    const { user } = getAuth(c);
    const copy = svc.duplicateProject(getDb(), c.req.param("id"), user.id);
    if (!copy) return c.json(notFound(), 404);
    return c.json(copy, 201);
  });

  /**
   * Sincronização em lote: upserts e deletes por chave primária.
   * Idempotente — reenviar o mesmo lote não altera o resultado.
   */
  app.post("/:id/sync", async (c) => {
    const id = c.req.param("id");
    const denied = guard(c, id, "write");
    if (denied) return denied;
    if (!svc.getProjectRow(getDb(), id)) return c.json(notFound(), 404);

    const body = (await c.req.json().catch(() => null)) as SyncBatch | null;
    if (!body || typeof body !== "object") {
      return c.json(badRequest("Corpo ausente ou inválido"), 400);
    }

    try {
      const result = applySync(getDb(), id, {
        upserts: body.upserts ?? {},
        deletes: body.deletes ?? {},
      });
      // Snapshot periódico: no máximo um a cada 5 minutos em uso contínuo.
      maybeSnapshot(getDb(), id);
      return c.json(result);
    } catch (err) {
      if (err instanceof SyncError) {
        return c.json({ error: { code: err.code, message: err.message } }, 400);
      }
      throw err;
    }
  });

  /** Cria um snapshot de recuperação sob demanda. */
  app.post("/:id/snapshot", (c) => {
    const denied = guard(c, c.req.param("id"), "write");
    if (denied) return denied;

    const info = createSnapshot(getDb(), c.req.param("id"));
    if (!info) return c.json(notFound(), 404);
    return c.json({ snapshot: info }, 201);
  });

  /**
   * Importação transacional (specs/import-export — "Importação
   * transacional"): substitui ou mescla dados em uma única transação;
   * qualquer falha desfaz tudo (nada de estado parcial).
   */
  app.post("/:id/import", async (c) => {
    const id = c.req.param("id");
    const denied = guard(c, id, "write");
    if (denied) return denied;
    if (!svc.getProjectRow(getDb(), id)) return c.json(notFound(), 404);

    const body = (await c.req.json().catch(() => null)) as ImportPayload | null;
    if (!body || typeof body !== "object") {
      return c.json(badRequest("Corpo ausente ou inválido"), 400);
    }
    if (body.mode !== "replace" && body.mode !== "merge") {
      return c.json(badRequest("`mode` deve ser “replace” ou “merge”"), 400);
    }
    if (!body.upserts || typeof body.upserts !== "object" || Array.isArray(body.upserts)) {
      return c.json(badRequest("Informe `upserts`"), 400);
    }
    if (body.mode === "replace" && !Array.isArray(body.replaceEntities)) {
      return c.json(badRequest("Informe `replaceEntities` na substituição"), 400);
    }
    const replaceEntities = Array.isArray(body.replaceEntities)
      ? body.replaceEntities.filter((entity): entity is string => typeof entity === "string")
      : [];

    try {
      const result = importProjectData(getDb(), id, {
        mode: body.mode,
        replaceEntities,
        upserts: body.upserts,
      });
      // Snapshot periódico: mesmo ritmo do sync.
      maybeSnapshot(getDb(), id);
      return c.json(result);
    } catch (err) {
      if (err instanceof SyncError) {
        return c.json({ error: { code: err.code, message: err.message } }, 400);
      }
      // Violação de restrição/FK: a transação já desfez tudo.
      return c.json(
        {
          error: {
            code: "import_failed",
            message: "Falha ao aplicar a importação — nada foi alterado.",
          },
        },
        400,
      );
    }
  });

  /** Recupera os dados do projeto a partir de um snapshot. */
  app.post("/:id/recover", async (c) => {
    const id = c.req.param("id");
    const denied = guard(c, id, "write");
    if (denied) return denied;

    const body = (await c.req.json().catch(() => null)) as { snapshotId?: string } | null;
    if (!body?.snapshotId) {
      return c.json(badRequest("Informe `snapshotId`"), 400);
    }

    const recovered = recoverFromSnapshot(getDb(), id, body.snapshotId);
    if (!recovered) {
      return c.json(
        { error: { code: "not_found", message: "Snapshot não encontrado" } },
        404,
      );
    }
    return c.json(svc.getProject(getDb(), id));
  });

  /** Exclui definitivamente (cascata); guarda cópia por 10 s para desfazer. */
  app.delete("/:id", (c) => {
    const denied = guard(c, c.req.param("id"), "owner");
    if (denied) return denied;

    const removed = svc.deleteProject(getDb(), c.req.param("id"));
    if (!removed) return c.json(notFound(), 404);
    return c.body(null, 204);
  });

  /** Desfaz uma exclusão recente. */
  app.post("/:id/restore", (c) => {
    // o projeto já foi excluído: a autorização olha o dono na cópia guardada
    const { user } = getAuth(c);
    const deletedOwner = svc.deletedOwnerId(getDb(), c.req.param("id"));
    if (deletedOwner === undefined) return c.json(notFound(), 404);
    if (user.role !== "admin" && deletedOwner !== user.id) {
      return c.json(
        { error: { code: "forbidden", message: "Apenas o dono do projeto pode desfazer" } },
        403,
      );
    }

    const restored = svc.restoreProject(getDb(), c.req.param("id"));
    if (!restored) {
      return c.json(
        { error: { code: "not_found", message: "Nenhuma exclusão recente para desfazer" } },
        404,
      );
    }
    return c.json(restored, 201);
  });

  /* ------------------------------------------------- compartilhamento --- */

  /** Membros do projeto (qualquer membro pode ver quem tem acesso). */
  app.get("/:id/members", (c) => {
    const denied = guard(c, c.req.param("id"), "read");
    if (denied) return denied;
    return c.json({ members: sharing.listMembers(getDb(), c.req.param("id")) });
  });

  /** Adiciona ou atualiza um membro (dono/admin). `email` identifica o usuário. */
  app.post("/:id/members", async (c) => {
    const denied = guard(c, c.req.param("id"), "owner");
    if (denied) return denied;

    const body = (await c.req.json().catch(() => null)) as {
      email?: unknown;
      role?: unknown;
    } | null;
    if (!body || typeof body.email !== "string" || !sharing.isMemberRole(body.role)) {
      return c.json(badRequest("Informe `email` e `role` (editor ou viewer)"), 400);
    }

    const target = getUserByEmail(getDb(), body.email);
    if (!target) {
      return c.json(
        { error: { code: "user_not_found", message: "Usuário não encontrado" } },
        404,
      );
    }

    const project = svc.getProjectRow(getDb(), c.req.param("id"));
    if (project?.ownerId === target.id) {
      return c.json(
        { error: { code: "is_owner", message: "Este usuário já é o dono do projeto" } },
        400,
      );
    }

    const member = sharing.upsertMember(getDb(), c.req.param("id"), target.id, body.role);
    return c.json({ member: { userId: target.id, role: member.role } }, 201);
  });

  /** Altera o papel do membro (dono/admin). */
  app.patch("/:id/members/:userId", async (c) => {
    const denied = guard(c, c.req.param("id"), "owner");
    if (denied) return denied;

    const body = (await c.req.json().catch(() => null)) as { role?: unknown } | null;
    if (!body || !sharing.isMemberRole(body.role)) {
      return c.json(badRequest("`role` deve ser editor ou viewer"), 400);
    }

    const member = sharing.upsertMember(getDb(), c.req.param("id"), c.req.param("userId"), body.role);
    return c.json({ member: { userId: member.userId, role: member.role } });
  });

  /** Remove o membro (dono/admin). */
  app.delete("/:id/members/:userId", (c) => {
    const denied = guard(c, c.req.param("id"), "owner");
    if (denied) return denied;

    const removed = sharing.removeMember(getDb(), c.req.param("id"), c.req.param("userId"));
    if (!removed) return c.json(notFound(), 404);
    return c.body(null, 204);
  });

  return app;
}
