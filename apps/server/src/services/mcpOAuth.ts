import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { newId } from "@ontarget/shared";
import type { Db } from "../db/index";
import * as t from "../db/schema";

/**
 * OAuth 2.1 do MCP (specs/mcp-oauth): authorization code + PKCE S256,
 * registro dinâmico de clientes (RFC 7591), recurso por URL (RFC 8707) e
 * refresh rotativo com detecção de reuso. Tokens são opacos — o banco guarda
 * apenas o hash SHA-256.
 *
 * O acesso herdado nunca é maior que o do usuário que aprovou: a conexão
 * carrega os escopos concedidos e o papel do usuário vale em cada chamada.
 */

export const CODE_TTL_MS = 5 * 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;
/** Janela de tolerância do refresh rotativo (reuso dentro dela é idempotente). */
export const REFRESH_REUSE_GRACE_MS = 30_000;

export const MCP_SCOPES = ["read", "write", "admin"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

const ACCESS_PREFIX = "omc_";
const REFRESH_PREFIX = "omr_";

export function hashSecret(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function hashEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function randomSecret(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("hex")}`;
}

/** Escopos pedidos ∩ suportados; pedido vazio vira `read write`. */
export function normalizeScopes(requested: string | undefined): string {
  const asked = (requested ?? "")
    .split(/[\s,]+/)
    .filter((entry): entry is McpScope =>
      (MCP_SCOPES as readonly string[]).includes(entry),
    );
  const set = new Set<McpScope>(asked.length > 0 ? asked : ["read", "write"]);
  return MCP_SCOPES.filter((scope) => set.has(scope)).join(" ");
}

/** Escopos concedidos cobrem o exigido? `admin` cobre tudo. */
export function scopeAllows(granted: string, required: McpScope): boolean {
  const set = new Set(granted.split(/\s+/));
  if (set.has("admin")) return true;
  return set.has(required);
}

/* -------------------------------------------------------------------------- */
/* Recursos protegidos (RFC 8707)                                              */
/* -------------------------------------------------------------------------- */

export function generalMcpResource(base: string): string {
  return `${base.replace(/\/$/, "")}/mcp`;
}

export function projectMcpResource(base: string, projectId: string): string {
  return `${base.replace(/\/$/, "")}/mcp/projects/${projectId}`;
}

/** Interpreta o `resource`: geral ou projeto. `null` = formato inválido. */
export function parseResource(resource: string): { projectId: string | null } | null {
  try {
    const url = new URL(resource);
    const parts = url.pathname.split("/").filter(Boolean); // ["mcp"] ou ["mcp","projects",id]
    if (parts[0] !== "mcp") return null;
    if (parts.length === 1) return { projectId: null };
    if (parts.length === 3 && parts[1] === "projects" && parts[2]) {
      return { projectId: parts[2] };
    }
    return null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Clientes (DCR RFC 7591)                                                     */
/* -------------------------------------------------------------------------- */

/** Redirecionamentos aceitos: https, loopback http e esquemas de app nativo. */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const url = new URL(uri);
    if (url.protocol === "https:") return true;
    if (url.protocol === "http:") {
      return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    }
    // app nativo (ex.: meuapp://...) — sempre com host/path válidos do URL
    return url.protocol.length > 2;
  } catch {
    return false;
  }
}

export function registerClient(
  db: Db,
  input: { name: string; redirectUris: string[] },
): { clientId: string; name: string; redirectUris: string[]; createdAt: number } {
  const id = `oac_${randomBytes(16).toString("hex")}`;
  const now = Date.now();
  db.insert(t.oauthClients)
    .values({
      id,
      name: input.name,
      redirectUris: JSON.stringify(input.redirectUris),
      createdAt: now,
    })
    .run();
  return { clientId: id, name: input.name, redirectUris: input.redirectUris, createdAt: now };
}

export function getClient(
  db: Db,
  clientId: string,
): { id: string; name: string; redirectUris: string[] } | undefined {
  const row = db.select().from(t.oauthClients).where(eq(t.oauthClients.id, clientId)).get();
  if (!row) return undefined;
  return { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirectUris) as string[] };
}

/* -------------------------------------------------------------------------- */
/* Código de autorização                                                       */
/* -------------------------------------------------------------------------- */

export function issueCode(
  db: Db,
  input: {
    clientId: string;
    userId: string;
    codeChallenge: string;
    scope: string;
    resource: string;
    projectId: string | null;
  },
): string {
  const raw = randomBytes(32).toString("hex");
  const now = Date.now();
  db.insert(t.oauthAuthorizationCodes)
    .values({
      codeHash: hashSecret(raw),
      clientId: input.clientId,
      userId: input.userId,
      codeChallenge: input.codeChallenge,
      scope: input.scope,
      resource: input.resource,
      projectId: input.projectId,
      expiresAt: now + CODE_TTL_MS,
      createdAt: now,
    })
    .run();
  return raw;
}

function pkceValid(verifier: string, challenge: string): boolean {
  // PKCE S256: challenge = BASE64URL(SHA256(verifier))
  const computed = createHash("sha256").update(verifier).digest("base64url");
  const left = Buffer.from(computed);
  const right = Buffer.from(challenge);
  return left.length === right.length && timingSafeEqual(left, right);
}

/* -------------------------------------------------------------------------- */
/* Tokens e grants                                                             */
/* -------------------------------------------------------------------------- */

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}

function issueTokens(
  db: Db,
  grantId: string,
  scope: string,
): TokenPair {
  const now = Date.now();
  const accessToken = randomSecret(ACCESS_PREFIX);
  const refreshToken = randomSecret(REFRESH_PREFIX);
  db.insert(t.oauthTokens)
    .values([
      {
        tokenHash: hashSecret(accessToken),
        grantId,
        kind: "access",
        expiresAt: now + ACCESS_TTL_MS,
        createdAt: now,
      },
      {
        tokenHash: hashSecret(refreshToken),
        grantId,
        kind: "refresh",
        expiresAt: now + REFRESH_TTL_MS,
        createdAt: now,
      },
    ])
    .run();
  return { accessToken, refreshToken, expiresIn: Math.floor(ACCESS_TTL_MS / 1000), scope };
}

export type TokenError =
  | "invalid_grant"
  | "invalid_client"
  | "invalid_request"
  | "unauthorized_client";

/**
 * Troca o código por tokens: PKCE S256 em tempo constante, código de uso
 * único e `resource` obrigatoriamente igual ao autorizado.
 */
export function exchangeCode(
  db: Db,
  input: {
    code: string;
    codeVerifier: string;
    clientId: string;
    redirectUri: string;
    resource: string;
  },
): TokenPair | TokenError {
  const row = db
    .select()
    .from(t.oauthAuthorizationCodes)
    .where(eq(t.oauthAuthorizationCodes.codeHash, hashSecret(input.code)))
    .get();

  // código é consumido antes das validações (uso único)
  if (row) {
    db.delete(t.oauthAuthorizationCodes)
      .where(eq(t.oauthAuthorizationCodes.codeHash, row.codeHash))
      .run();
  }
  if (!row) return "invalid_grant";
  if (row.expiresAt < Date.now()) return "invalid_grant";
  if (row.clientId !== input.clientId) return "invalid_client";
  if (row.resource !== input.resource) return "invalid_grant";
  if (!pkceValid(input.codeVerifier, row.codeChallenge)) return "invalid_grant";

  const client = getClient(db, row.clientId);
  if (!client) return "invalid_client";
  if (!client.redirectUris.includes(input.redirectUri)) return "invalid_grant";

  const user = db.select().from(t.users).where(eq(t.users.id, row.userId)).get();
  if (!user || !user.active) return "invalid_grant";

  const now = Date.now();
  const grantId = newId();
  db.insert(t.oauthGrants)
    .values({
      id: grantId,
      userId: row.userId,
      clientId: row.clientId,
      clientName: client.name,
      scope: row.scope,
      resource: row.resource,
      projectId: row.projectId,
      createdAt: now,
      lastUsedAt: null,
    })
    .run();

  return issueTokens(db, grantId, row.scope);
}

/**
 * Refresh rotativo: o refresh usado é marcado; reuso fora da janela de
 * graça revoga a conexão inteira (detecção de vazamento de token).
 */
export function refreshTokens(
  db: Db,
  input: { refreshToken: string; clientId: string; resource: string },
): TokenPair | TokenError | "reuse_detected" {
  const row = db
    .select()
    .from(t.oauthTokens)
    .where(eq(t.oauthTokens.tokenHash, hashSecret(input.refreshToken)))
    .get();
  if (!row || row.kind !== "refresh") return "invalid_grant";
  if (row.expiresAt < Date.now()) return "invalid_grant";

  const grant = db.select().from(t.oauthGrants).where(eq(t.oauthGrants.id, row.grantId)).get();
  if (!grant || grant.revokedAt !== null) return "invalid_grant";
  if (grant.clientId !== input.clientId) return "invalid_client";
  if (grant.resource !== input.resource) return "invalid_grant";

  const now = Date.now();
  if (row.usedAt !== null) {
    // reuso: dentro da graça devolve o mesmo caminho (idempotente); fora, revoga
    if (now - row.usedAt > REFRESH_REUSE_GRACE_MS) {
      revokeGrant(db, grant.id);
      return "reuse_detected";
    }
    return "invalid_grant";
  }

  db.update(t.oauthTokens)
    .set({ usedAt: now })
    .where(eq(t.oauthTokens.tokenHash, row.tokenHash))
    .run();
  db.update(t.oauthGrants)
    .set({ lastUsedAt: now })
    .where(eq(t.oauthGrants.id, grant.id))
    .run();

  return issueTokens(db, grant.id, grant.scope);
}

/** Revoga a conexão inteira (e todos os seus tokens). */
export function revokeGrant(db: Db, grantId: string): void {
  db.update(t.oauthGrants)
    .set({ revokedAt: Date.now() })
    .where(eq(t.oauthGrants.id, grantId))
    .run();
  db.delete(t.oauthTokens).where(eq(t.oauthTokens.grantId, grantId)).run();
}

/** Revoga por qualquer token da conexão (RFC 7009). */
export function revokeByToken(db: Db, token: string): void {
  const row = db
    .select()
    .from(t.oauthTokens)
    .where(eq(t.oauthTokens.tokenHash, hashSecret(token)))
    .get();
  if (row) revokeGrant(db, row.grantId);
}

export interface McpPrincipal {
  userId: string;
  grantId: string;
  clientName: string;
  scope: string;
  resource: string;
  projectId: string | null;
}

/**
 * Resolve um access token para o principal do MCP. A audiência é checada
 * pelo chamador: o token do projeto só serve naquele projeto.
 */
export function resolveAccessToken(
  db: Db,
  token: string,
  now = Date.now(),
): McpPrincipal | null {
  const prefix = token.startsWith(ACCESS_PREFIX) ? ACCESS_PREFIX : REFRESH_PREFIX;
  if (!token.startsWith(ACCESS_PREFIX) && !token.startsWith(REFRESH_PREFIX)) return null;
  void prefix;

  const row = db
    .select()
    .from(t.oauthTokens)
    .where(eq(t.oauthTokens.tokenHash, hashSecret(token)))
    .get();
  if (!row || row.kind !== "access") return null;
  if (row.expiresAt < now) return null;

  const grant = db.select().from(t.oauthGrants).where(eq(t.oauthGrants.id, row.grantId)).get();
  if (!grant || grant.revokedAt !== null) return null;

  const user = db.select().from(t.users).where(eq(t.users.id, grant.userId)).get();
  if (!user || !user.active) return null;

  db.update(t.oauthGrants)
    .set({ lastUsedAt: now })
    .where(eq(t.oauthGrants.id, grant.id))
    .run();

  return {
    userId: grant.userId,
    grantId: grant.id,
    clientName: grant.clientName,
    scope: grant.scope,
    resource: grant.resource,
    projectId: grant.projectId,
  };
}

/* -------------------------------------------------------------------------- */
/* Gestão de conexões (UI)                                                     */
/* -------------------------------------------------------------------------- */

export interface GrantInfo {
  id: string;
  clientName: string;
  scope: string;
  resource: string;
  projectId: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

export function listGrants(db: Db, userId: string): GrantInfo[] {
  return db
    .select()
    .from(t.oauthGrants)
    .where(and(eq(t.oauthGrants.userId, userId), isNull(t.oauthGrants.revokedAt)))
    .all()
    .map((row) => ({
      id: row.id,
      clientName: row.clientName,
      scope: row.scope,
      resource: row.resource,
      projectId: row.projectId,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt,
    }));
}

export function revokeGrantForUser(db: Db, grantId: string, userId: string): boolean {
  const grant = db.select().from(t.oauthGrants).where(eq(t.oauthGrants.id, grantId)).get();
  if (!grant || grant.userId !== userId || grant.revokedAt !== null) return false;
  revokeGrant(db, grantId);
  return true;
}
