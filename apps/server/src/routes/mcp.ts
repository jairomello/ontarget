import { Hono, type Context } from "hono";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CORE_VERSION } from "@ontarget/core";
import type { Db } from "../db/index";
import { getUserById } from "../services/accounts";
import {
  generalMcpResource,
  parseResource,
  projectMcpResource,
  resolveAccessToken,
} from "../services/mcpOAuth";
import { registerReadTools, type McpContext } from "../services/mcpTools";
import { registerWriteTools } from "../services/mcpWriteTools";
import { roleOf } from "../services/sharing";
import { publicOrigin } from "../publicOrigin";

/**
 * Endpoint MCP (specs/mcp): Streamable HTTP stateless hospedado no próprio
 * app, em duas audiências — `/mcp` (geral) e `/mcp/projects/:projectId`
 * (travado no projeto). O token OAuth nunca toca a API por cookie: ele
 * autentica só aqui e as chamadas rodam in-process com as guardas de papel.
 */

function unauthorized(c: Context, resourcePath: string): Response {
  const base = publicOrigin(c);
  return c.json(
    { error: { code: "unauthorized", message: "Token OAuth ausente ou inválido" } },
    401,
    {
      "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${base}/.well-known/oauth-protected-resource/${resourcePath}"`,
    },
  );
}

function bearerOf(c: Context): string | null {
  const header = c.req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1]!.trim() : null;
}

/** Resolve o principal checando a audiência do token contra a rota. */
function principalFor(
  c: Context,
  getDb: () => Db,
  routeProjectId: string | null,
): McpContext | Response {
  const token = bearerOf(c);
  if (!token) return unauthorized(c, routeProjectId ? `mcp/projects/${routeProjectId}` : "mcp");

  const principal = resolveAccessToken(getDb(), token);
  if (!principal) {
    return unauthorized(c, routeProjectId ? `mcp/projects/${routeProjectId}` : "mcp");
  }

  const base = publicOrigin(c);
  // audiência (RFC 8707): o token do projeto só serve naquele projeto; o
  // token geral serve como recurso pai em qualquer rota
  const routeResource = routeProjectId
    ? projectMcpResource(base, routeProjectId)
    : generalMcpResource(base);
  const tokenResource = parseResource(principal.resource);
  if (!tokenResource) return unauthorized(c, routeProjectId ? `mcp/projects/${routeProjectId}` : "mcp");
  const general = generalMcpResource(base);
  const audienceOk =
    principal.resource === routeResource ||
    principal.resource === general ||
    // tolera instalação atrás de proxy com origem diferente na emissão
    tokenResource.projectId === routeProjectId;
  if (!audienceOk) {
    return unauthorized(c, routeProjectId ? `mcp/projects/${routeProjectId}` : "mcp");
  }

  const user = getUserById(getDb(), principal.userId);
  if (!user || !user.active) {
    return unauthorized(c, routeProjectId ? `mcp/projects/${routeProjectId}` : "mcp");
  }

  return {
    db: getDb(),
    userId: user.id,
    isAdmin: user.role === "admin",
    scope: principal.scope,
    lockedProjectId: routeProjectId,
  };
}

export function mcpRoutes(getDb: () => Db) {
  const app = new Hono();

  const handle = (routeProjectId: string | null) => async (c: Context): Promise<Response> => {
    const resolved = principalFor(c, getDb, routeProjectId);
    if ("status" in resolved) return resolved;

    // Streamable HTTP stateless: um servidor por requisição, resposta JSON
    const server = new McpServer({ name: "ontarget", version: CORE_VERSION });
    registerReadTools(server, resolved);
    // tools de escrita só entram quando o papel permite (leitor = só leitura)
    const lockedRole = routeProjectId
      ? roleOf(getDb(), routeProjectId, resolved.userId, { isAdmin: resolved.isAdmin })
      : null;
    registerWriteTools(server, resolved, lockedRole);

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  };

  app.all("/mcp", handle(null));
  app.all("/mcp/projects/:projectId", async (c) => {
    const projectId = c.req.param("projectId");
    // esconde existência de projeto alheio mesmo para token válido de projeto
    return handle(projectId)(c);
  });

  return app;
}
