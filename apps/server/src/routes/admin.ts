import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT, type Db } from "../db/index";
import type { AuthEnv } from "../middleware/auth";
import { getAuth } from "../middleware/auth";
import {
  AccountsError,
  createUser,
  getUserById,
  hashPassword,
  isUserRole,
  listUsers,
  setAvatarPath,
  updateUserAccount,
  updateUserPassword,
  updateUserRole,
  type UserRole,
} from "../services/accounts";
import { MAX_AVATAR_BYTES, DEFAULT_AVATARS_DIR, sniffImage } from "./users";

/**
 * Administração da plataforma (specs/admin): usuários, papéis e reset de
 * senha. Toda a superfície é restrita a `role === "admin"` — a checagem de
 * interface é só conveniência, a guarda é aqui.
 */

/** Senha temporária gerada em convites/resets (exibida uma única vez). */
function temporaryPassword(): string {
  return `ontarget-${randomBytes(9).toString("base64url")}`;
}

function publicAdminUser(user: {
  id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
  avatarPath: string | null;
  lastLoginAt: number | null;
  createdAt: number;
  updatedAt: number;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    active: user.active,
    hasAvatar: user.avatarPath !== null,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export function adminRoutes(getDb: () => Db) {
  const app = new Hono<AuthEnv>();

  // guarda única: admin em toda a superfície /api/admin
  app.use("*", async (c, next) => {
    const { user } = getAuth(c);
    if (user.role !== "admin") {
      return c.json(
        { error: { code: "forbidden", message: "Acesso restrito a administradores" } },
        403,
      );
    }
    return next();
  });

  /** Lista de usuários da instalação. */
  app.get("/users", (c) => {
    const users = listUsers(getDb()).map(publicAdminUser);
    return c.json({ users });
  });

  /**
   * Convite: cria a conta com senha temporária (o e-mail não é enviado nesta
   * instalação local — a senha volta na resposta, exibida uma única vez).
   */
  app.post("/users", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      email?: unknown;
      name?: unknown;
      role?: unknown;
    } | null;
    if (!body) return c.json({ error: { code: "invalid_body", message: "Informe os dados do convite" } }, 400);
    if (typeof body.email !== "string" || !body.email.includes("@")) {
      return c.json({ error: { code: "invalid_body", message: "E-mail inválido" } }, 400);
    }
    const role: UserRole = isUserRole(body.role) ? body.role : "member";
    const password = temporaryPassword();

    try {
      const user = await createUser(getDb(), {
        email: body.email,
        name: typeof body.name === "string" && body.name.trim() !== "" ? body.name : body.email,
        password,
        role,
      });
      return c.json({ user: publicAdminUser(user), password }, 201);
    } catch (error) {
      if (error instanceof AccountsError) {
        const status = error.code === "email_taken" ? 409 : 400;
        return c.json({ error: { code: error.code, message: error.message } }, status);
      }
      throw error;
    }
  });

  /** Edição administrativa: nome, e-mail e conta ativa. */
  app.patch("/users/:id", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      name?: unknown;
      email?: unknown;
      active?: unknown;
    } | null;
    if (!body || typeof body !== "object") {
      return c.json({ error: { code: "invalid_body", message: "JSON inválido" } }, 400);
    }

    const current = getAuth(c).user;
    const patch: { name?: string; email?: string; active?: boolean } = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string") {
        return c.json({ error: { code: "invalid_body", message: "Nome inválido" } }, 400);
      }
      patch.name = body.name;
    }
    if (body.email !== undefined) {
      if (typeof body.email !== "string") {
        return c.json({ error: { code: "invalid_body", message: "E-mail inválido" } }, 400);
      }
      patch.email = body.email;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") {
        return c.json({ error: { code: "invalid_body", message: "`active` deve ser booleano" } }, 400);
      }
      if (current.id === c.req.param("id") && !body.active) {
        return c.json(
          { error: { code: "self_deactivate", message: "Você não pode desativar a própria conta" } },
          400,
        );
      }
      patch.active = body.active;
    }

    try {
      const updated = updateUserAccount(getDb(), c.req.param("id"), patch);
      if (!updated) {
        return c.json({ error: { code: "user_not_found", message: "Usuário não encontrado" } }, 404);
      }
      return c.json({ user: publicAdminUser(updated) });
    } catch (error) {
      if (error instanceof AccountsError) {
        const status = error.code === "email_taken" ? 409 : 400;
        return c.json({ error: { code: error.code, message: error.message } }, status);
      }
      throw error;
    }
  });

  /** PUT /api/admin/users/:id/avatar — troca a foto do usuário (multipart). */
  app.put("/users/:id/avatar", async (c) => {
    const user = getUserById(getDb(), c.req.param("id"));
    if (!user) {
      return c.json({ error: { code: "user_not_found", message: "Usuário não encontrado" } }, 404);
    }

    const form = await c.req.formData().catch(() => null);
    const file = form?.get("avatar");
    if (!file || typeof file === "string") {
      return c.json(
        { error: { code: "invalid_body", message: "Envie o arquivo no campo avatar" } },
        400,
      );
    }
    if (file.size > MAX_AVATAR_BYTES) {
      return c.json({ error: { code: "avatar_too_large", message: "Imagem acima de 512 KB" } }, 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) {
      return c.json(
        { error: { code: "invalid_image", message: "Formato de imagem não aceito" } },
        415,
      );
    }

    const previous = user.avatarPath ? path.join(REPO_ROOT, user.avatarPath) : null;
    if (previous && existsSync(previous)) unlinkSync(previous);

    mkdirSync(DEFAULT_AVATARS_DIR, { recursive: true });
    const target = path.join(DEFAULT_AVATARS_DIR, `${user.id}.${kind}`);
    writeFileSync(target, bytes);
    setAvatarPath(getDb(), user.id, path.relative(REPO_ROOT, target));

    const updated = getUserById(getDb(), user.id) ?? user;
    return c.json({ user: publicAdminUser(updated) });
  });

  /** GET /api/admin/users/:id/avatar — serve a foto do usuário. */
  app.get("/users/:id/avatar", (c) => {
    const user = getUserById(getDb(), c.req.param("id"));
    if (!user?.avatarPath) {
      return c.json({ error: { code: "not_found", message: "Sem foto de perfil" } }, 404);
    }
    const file = path.join(REPO_ROOT, user.avatarPath);
    if (!existsSync(file)) {
      return c.json({ error: { code: "not_found", message: "Sem foto de perfil" } }, 404);
    }
    const ext = path.extname(file).slice(1);
    return new Response(Bun.file(file).stream(), {
      headers: {
        "content-type": ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
        "cache-control": "private, max-age=0, must-revalidate",
      },
    });
  });

  /** Reset de senha: gera e devolve uma senha temporária (uma única vez). */
  app.post("/users/:id/reset-password", async (c) => {
    const user = getUserById(getDb(), c.req.param("id"));
    if (!user) {
      return c.json({ error: { code: "user_not_found", message: "Usuário não encontrado" } }, 404);
    }
    const password = temporaryPassword();
    updateUserPassword(getDb(), user.id, await hashPassword(password));
    return c.json({ password });
  });

  /** Troca de papel (admin/member). */
  app.patch("/users/:id/role", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { role?: unknown } | null;
    if (!body || !isUserRole(body.role)) {
      return c.json({ error: { code: "invalid_body", message: "Papel inválido" } }, 400);
    }

    const current = getAuth(c).user;
    if (current.id === c.req.param("id") && body.role !== "admin") {
      return c.json(
        { error: { code: "last_admin", message: "Você não pode rebaixar o próprio papel" } },
        400,
      );
    }

    const user = updateUserRole(getDb(), c.req.param("id"), body.role);
    if (!user) {
      return c.json({ error: { code: "user_not_found", message: "Usuário não encontrado" } }, 404);
    }
    return c.json({ user: publicAdminUser(user) });
  });

  return app;
}
