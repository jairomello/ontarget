import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import type { Db } from "../db/index";
import { getUserById } from "../services/accounts";
import {
  exchangeCode,
  generalMcpResource,
  getClient,
  hashSecret,
  isAllowedRedirectUri,
  issueCode,
  listGrants,
  normalizeScopes,
  parseResource,
  projectMcpResource,
  refreshTokens,
  registerClient,
  resolveAccessToken,
  revokeByToken,
  revokeGrantForUser,
} from "../services/mcpOAuth";
import { getProjectRow } from "../services/projects";
import { SESSION_COOKIE, resolveSession } from "../services/sessions";
import { publicOrigin } from "../publicOrigin";

/**
 * Authorization Server do MCP (specs/mcp-oauth): OAuth 2.1 com PKCE S256,
 * registro dinâmico de clientes e recurso por URL (RFC 8707). As rotas de
 * consentimento e de gestão de conexões exigem sessão humana; registro,
 * token e revogação são públicos (como manda o protocolo).
 */

function badRequest(message: string) {
  return { error: { code: "invalid_request", message } } as const;
}

/** Base absoluta a partir da requisição (origem + caminho montado). */
function baseUrlOf(c: Context): string {
  return publicOrigin(c);
}

function redirectTo(uri: string, params: Record<string, string>): string {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

/** Sessão humana para as rotas de consentimento/gestão. */
function humanSession(c: Context, getDb: () => Db) {
  const token = getCookie(c, SESSION_COOKIE) ?? "";
  return resolveSession(getDb(), token);
}

export function mcpOAuthRoutes(getDb: () => Db) {
  const app = new Hono();

  /* ------------------------------------------------- metadados ---------- */

  const authorizationServerMetadata = (c: Context) => {
    const base = baseUrlOf(c);
    return c.json({
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/mcp/token`,
      registration_endpoint: `${base}/api/oauth/mcp/register`,
      revocation_endpoint: `${base}/api/oauth/mcp/revoke`,
      response_types: ["code"],
      grant_types: ["authorization_code", "refresh_token"],
      code_challenge_methods: ["S256"],
      token_endpoint_auth_method: "none",
      scopes_supported: ["read", "write", "admin"],
    });
  };

  app.get("/.well-known/oauth-authorization-server", authorizationServerMetadata);
  app.get("/.well-known/oauth-authorization-server/*", authorizationServerMetadata);

  const protectedResourceMetadata = (c: Context) => {
    const base = baseUrlOf(c);
    return c.json({
      resource: generalMcpResource(base),
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["read", "write", "admin"],
    });
  };

  app.get("/.well-known/oauth-protected-resource", protectedResourceMetadata);
  app.get("/.well-known/oauth-protected-resource/*", protectedResourceMetadata);

  /* ------------------------------------------------- registro (DCR) ----- */

  app.post("/api/oauth/mcp/register", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      client_name?: unknown;
      redirect_uris?: unknown;
    } | null;
    const name = typeof body?.client_name === "string" ? body.client_name.trim() : "";
    const uris = Array.isArray(body?.redirect_uris)
      ? body.redirect_uris.filter((entry): entry is string => typeof entry === "string")
      : [];

    if (name === "" || uris.length === 0) {
      return c.json(badRequest("Informe `client_name` e `redirect_uris`"), 400);
    }
    if (!uris.every(isAllowedRedirectUri)) {
      return c.json(badRequest("redirect_uri não permitido"), 400);
    }

    const client = registerClient(getDb(), { name, redirectUris: uris });
    return c.json(
      {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(client.createdAt / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      201,
    );
  });

  /* ------------------------------------------------- consentimento ------ */

  /** Valida os parâmetros do authorize e devolve o resumo para a tela. */
  app.get("/api/oauth/mcp/authorize/validate", (c) => {
    const session = humanSession(c, getDb);
    if (!session) return c.json({ error: { code: "unauthorized", message: "Sessão necessária" } }, 401);

    const query = c.req.query();
    const clientId = query.client_id ?? "";
    const redirectUri = query.redirect_uri ?? "";
    const resource = query.resource ?? "";
    const challenge = query.code_challenge ?? "";
    const method = query.code_challenge_method ?? "";
    const scope = normalizeScopes(query.scope);

    const client = getClient(getDb(), clientId);
    if (!client) return c.json(badRequest("client_id desconhecido"), 400);
    if (!client.redirectUris.includes(redirectUri)) {
      return c.json(badRequest("redirect_uri não registrado"), 400);
    }
    if (method !== "S256" || challenge === "") {
      return c.json(badRequest("PKCE S256 é obrigatório"), 400);
    }
    const parsed = parseResource(resource);
    if (!parsed) return c.json(badRequest("resource inválido"), 400);
    if (parsed.projectId && !getProjectRow(getDb(), parsed.projectId)) {
      return c.json(badRequest("resource inválido"), 400);
    }

    return c.json({
      client: { id: client.id, name: client.name, redirectHost: new URL(redirectUri).host },
      account: { email: session.user.email, name: session.user.name },
      scopes: scope.split(" "),
      resource,
      project: parsed.projectId ? { id: parsed.projectId } : null,
    });
  });

  app.post("/api/oauth/mcp/authorize/approve", async (c) => {
    const session = humanSession(c, getDb);
    if (!session) return c.json({ error: { code: "unauthorized", message: "Sessão necessária" } }, 401);

    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const clientId = typeof body?.client_id === "string" ? body.client_id : "";
    const redirectUri = typeof body?.redirect_uri === "string" ? body.redirect_uri : "";
    const resource = typeof body?.resource === "string" ? body.resource : "";
    const challenge = typeof body?.code_challenge === "string" ? body.code_challenge : "";
    const state = typeof body?.state === "string" ? body.state : "";
    const scope = normalizeScopes(typeof body?.scope === "string" ? body.scope : undefined);

    const client = getClient(getDb(), clientId);
    const parsed = parseResource(resource);
    if (!client || !client.redirectUris.includes(redirectUri) || !parsed || challenge === "") {
      return c.json(badRequest("parâmetros de autorização inválidos"), 400);
    }
    if (parsed.projectId && !getProjectRow(getDb(), parsed.projectId)) {
      return c.json(badRequest("parâmetros de autorização inválidos"), 400);
    }

    const code = issueCode(getDb(), {
      clientId,
      userId: session.user.id,
      codeChallenge: challenge,
      scope,
      resource,
      projectId: parsed.projectId,
    });

    return c.json({ redirectUrl: redirectTo(redirectUri, { code, ...(state ? { state } : {}) }) });
  });

  app.post("/api/oauth/mcp/authorize/deny", async (c) => {
    const session = humanSession(c, getDb);
    if (!session) return c.json({ error: { code: "unauthorized", message: "Sessão necessária" } }, 401);

    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const redirectUri = typeof body?.redirect_uri === "string" ? body.redirect_uri : "";
    const state = typeof body?.state === "string" ? body.state : "";
    if (!isAllowedRedirectUri(redirectUri)) return c.json(badRequest("redirect_uri inválido"), 400);

    return c.json({
      redirectUrl: redirectTo(redirectUri, {
        error: "access_denied",
        ...(state ? { state } : {}),
      }),
    });
  });

  /* ------------------------------------------------- token -------------- */

  app.post("/api/oauth/mcp/token", async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    let params: Record<string, string> = {};
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await c.req.parseBody().catch(() => null);
      params = Object.fromEntries(
        Object.entries(form ?? {}).map(([key, value]) => [key, String(value)]),
      );
    } else {
      const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
      params = Object.fromEntries(
        Object.entries(body ?? {}).map(([key, value]) => [key, String(value)]),
      );
    }

    const grantType = params.grant_type ?? "";
    const resource = params.resource ?? "";
    const clientId = params.client_id ?? "";

    if (grantType === "authorization_code") {
      const result = exchangeCode(getDb(), {
        code: params.code ?? "",
        codeVerifier: params.code_verifier ?? "",
        clientId,
        redirectUri: params.redirect_uri ?? "",
        resource,
      });
      if (typeof result === "string") {
        return c.json({ error: { code: result, message: "Troca de código recusada" } }, 400);
      }
      return c.json({
        access_token: result.accessToken,
        token_type: "Bearer",
        expires_in: result.expiresIn,
        refresh_token: result.refreshToken,
        scope: result.scope,
      });
    }

    if (grantType === "refresh_token") {
      const result = refreshTokens(getDb(), {
        refreshToken: params.refresh_token ?? "",
        clientId,
        resource,
      });
      if (typeof result === "string") {
        return c.json({ error: { code: result, message: "Refresh recusado" } }, 400);
      }
      return c.json({
        access_token: result.accessToken,
        token_type: "Bearer",
        expires_in: result.expiresIn,
        refresh_token: result.refreshToken,
        scope: result.scope,
      });
    }

    return c.json(badRequest("grant_type não suportado"), 400);
  });

  /* ------------------------------------------------- revogação ---------- */

  app.post("/api/oauth/mcp/revoke", async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    let token = "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await c.req.parseBody().catch(() => null);
      token = String((form ?? {}).token ?? "");
    } else {
      const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
      token = typeof body?.token === "string" ? body.token : "";
    }
    if (token !== "") revokeByToken(getDb(), token);
    // RFC 7009: sempre 200, mesmo para token desconhecido
    return c.json({ ok: true });
  });

  /* ------------------------------------------------- conexões (UI) ------ */

  app.get("/api/oauth/mcp/grants", (c) => {
    const session = humanSession(c, getDb);
    if (!session) return c.json({ error: { code: "unauthorized", message: "Sessão necessária" } }, 401);
    return c.json({ grants: listGrants(getDb(), session.user.id) });
  });

  app.delete("/api/oauth/mcp/grants/:id", (c) => {
    const session = humanSession(c, getDb);
    if (!session) return c.json({ error: { code: "unauthorized", message: "Sessão necessária" } }, 401);
    const removed = revokeGrantForUser(getDb(), c.req.param("id"), session.user.id);
    if (!removed) {
      return c.json({ error: { code: "not_found", message: "Conexão não encontrada" } }, 404);
    }
    return c.body(null, 204);
  });

  return app;
}

export { generalMcpResource, projectMcpResource, resolveAccessToken, hashSecret };
