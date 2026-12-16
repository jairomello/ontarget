import { afterAll, describe, expect, it, setSystemTime } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { createDb } from "../src/db/index";
import { updateUserRole } from "../src/services/accounts";
import { createAuthedApp, seedSession } from "./helpers/auth";

/**
 * MCP com OAuth 2.1 (specs/mcp-oauth e specs/mcp): DCR, consentimento,
 * troca por tokens com PKCE, audiência por recurso (geral vs projeto),
 * tools de leitura e guarda de papel.
 */

const TEST_ROOT = "/tmp/opencode/ontarget-tests";
mkdirSync(TEST_ROOT, { recursive: true });
const dir = mkdtempSync(path.join(TEST_ROOT, "mcp-oauth-"));
const db = createDb(path.join(dir, "mcp.db"));
const { app, session, fetch } = await createAuthedApp(db);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const BASE = "http://localhost";

function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function registerClient(name: string): Promise<{ clientId: string; redirectUri: string }> {
  const redirectUri = "http://127.0.0.1:8765/callback";
  const res = await app.fetch(
    new Request(`${BASE}/api/oauth/mcp/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: name, redirect_uris: [redirectUri] }),
    }),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as { client_id: string };
  return { clientId: body.client_id, redirectUri };
}

async function authorize(
  clientId: string,
  redirectUri: string,
  resource: string,
  cookie: string,
): Promise<{ code: string; verifier: string }> {
  const { verifier, challenge } = pkce();

  const validate = await app.fetch(
    new Request(
      `${BASE}/api/oauth/mcp/authorize/validate?client_id=${clientId}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&code_challenge=${challenge}&code_challenge_method=S256` +
        `&scope=${encodeURIComponent("read write")}&resource=${encodeURIComponent(resource)}`,
      { headers: { cookie } },
    ),
  );
  expect(validate.status).toBe(200);

  const approve = await app.fetch(
    new Request(`${BASE}/api/oauth/mcp/authorize/approve`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        client_id: clientId,
        redirect_uri: redirectUri,
        code_challenge: challenge,
        scope: "read write",
        resource,
        state: "abc",
      }),
    }),
  );
  expect(approve.status).toBe(200);
  const { redirectUrl } = (await approve.json()) as { redirectUrl: string };
  const code = new URL(redirectUrl).searchParams.get("code");
  expect(code).toBeTruthy();
  return { code: code!, verifier };
}

async function token(body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await app.fetch(
    new Request(`${BASE}/api/oauth/mcp/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, ...(await res.json()) } as Record<string, unknown>;
}

async function rpc(
  bearer: string | null,
  method: string,
  params: Record<string, unknown> = {},
  url = `${BASE}/mcp`,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await app.fetch(
    new Request(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await res.text();
  // enableJsonResponse: a resposta é um JSON-RPC direto (ou envelope SSE)
  const json = text.startsWith("event:") || text.startsWith("data:")
    ? JSON.parse(text.split("data:").at(-1)!.trim())
    : JSON.parse(text || "{}");
  return { status: res.status, body: json };
}

async function callTool(
  bearer: string | null,
  name: string,
  args: Record<string, unknown>,
  url = `${BASE}/mcp`,
) {
  const { status, body } = await rpc(bearer, "tools/call", { name, arguments: args }, url);
  return { status, body };
}

describe("MCP OAuth: fluxo completo", () => {
  it("DCR → consentimento → token → tools de leitura", async () => {
    // membro comum: admin da plataforma enxerga todos os projetos por desenho
    updateUserRole(db, session.user.id, "member");

    const { clientId, redirectUri } = await registerClient("agente-teste");
    const { code, verifier } = await authorize(
      clientId,
      redirectUri,
      `${BASE}/mcp`,
      session.cookie,
    );

    // PKCE errado é recusado
    const wrong = await token({
      grant_type: "authorization_code",
      code,
      code_verifier: "verificador-errado",
      client_id: clientId,
      redirect_uri: redirectUri,
      resource: `${BASE}/mcp`,
    });
    expect(wrong.status).toBe(400);

    // novo código para a troca correta
    const fresh = await authorize(clientId, redirectUri, `${BASE}/mcp`, session.cookie);
    const issued = await token({
      grant_type: "authorization_code",
      code: fresh.code,
      code_verifier: fresh.verifier,
      client_id: clientId,
      redirect_uri: redirectUri,
      resource: `${BASE}/mcp`,
    });
    expect(issued.status).toBe(200);
    const accessToken = issued.access_token as string;
    expect(String(issued.token_type)).toBe("Bearer");

    // sem token: 401 com indicação do resource metadata
    const anon = await rpc(null, "tools/list");
    expect(anon.status).toBe(401);

    // initialize + catálogo
    const init = await rpc(accessToken, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "teste", version: "1" },
    });
    expect(init.status).toBe(200);

    const tools = await rpc(accessToken, "tools/list");
    const names = ((tools.body.result as { tools: Array<{ name: string }> }).tools ?? []).map(
      (tool) => tool.name,
    );
    expect(names).toContain("list_projects");
    expect(names).toContain("get_project");
    expect(names).toContain("calculate_schedule");

    // o projeto criado pela sessão aparece para o token
    const created = await fetch(
      new Request(`${BASE}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Projeto MCP", templateKey: "vazio" }),
      }),
    );
    expect(created.status).toBe(201);
    const { project } = (await created.json()) as { project: { id: string } };

    const listed = await callTool(accessToken, "list_projects", {});
    const payload = JSON.parse(
      (listed.body.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { projects: Array<{ project_id: string }> };
    expect(payload.projects.some((row) => row.project_id === project.id)).toBe(true);

    const detail = await callTool(accessToken, "get_project", { projectId: project.id });
    expect(detail.status).toBe(200);
    expect(JSON.stringify(detail.body)).toContain("Projeto MCP");

    // projeto de outro usuário não aparece
    const other = await seedSession(db, { name: "Outra Pessoa" });
    const otherFetch = (await import("./helpers/auth")).authedFetch(other, app);
    const otherProject = await otherFetch(
      new Request(`${BASE}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Projeto alheio", templateKey: "vazio" }),
      }),
    );
    const otherBody = (await otherProject.json()) as { project: { id: string } };
    const denied = await callTool(accessToken, "get_project", {
      projectId: otherBody.project.id,
    });
    expect(JSON.stringify(denied.body)).toContain("not_found");

    // refresh rotativo
    const rotated = await token({
      grant_type: "refresh_token",
      refresh_token: issued.refresh_token as string,
      client_id: clientId,
      resource: `${BASE}/mcp`,
    });
    expect(rotated.status).toBe(200);
    expect(rotated.access_token).not.toBe(accessToken);

    // reuso do refresh antigo FORA da janela de graça revoga a conexão inteira
    setSystemTime(new Date(Date.now() + 60_000));
    const reused = await token({
      grant_type: "refresh_token",
      refresh_token: issued.refresh_token as string,
      client_id: clientId,
      resource: `${BASE}/mcp`,
    });
    setSystemTime(); // relógio real
    expect(reused.status).toBe(400);

    // o token rotacionado também cai (grant revogado)
    const afterReuse = await rpc(rotated.access_token as string, "tools/list");
    expect(afterReuse.status).toBe(401);
  });

  it("token de projeto é travado no projeto e não atende o geral", async () => {
    const { clientId, redirectUri } = await registerClient("agente-projeto");

    const created = await fetch(
      new Request(`${BASE}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Projeto travado", templateKey: "vazio" }),
      }),
    );
    const { project } = (await created.json()) as { project: { id: string } };

    const { code, verifier } = await authorize(
      clientId,
      redirectUri,
      `${BASE}/mcp/projects/${project.id}`,
      session.cookie,
    );
    const issued = await token({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: redirectUri,
      resource: `${BASE}/mcp/projects/${project.id}`,
    });
    expect(issued.status).toBe(200);
    const accessToken = issued.access_token as string;

    // no projeto travado, list_projects devolve só ele
    const listed = await callTool(
      accessToken,
      "list_projects",
      {},
      `${BASE}/mcp/projects/${project.id}`,
    );
    const payload = JSON.parse(
      (listed.body.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { projects: Array<{ project_id: string }> };
    expect(payload.projects).toHaveLength(1);
    expect(payload.projects[0]!.project_id).toBe(project.id);

    // argumento de outro projeto é recusado
    const locked = await callTool(
      accessToken,
      "get_project",
      { projectId: "outro-projeto" },
      `${BASE}/mcp/projects/${project.id}`,
    );
    expect(JSON.stringify(locked.body)).toContain("mcp_project_locked");

    // e a rota geral não aceita o token do projeto
    const wrongAudience = await rpc(accessToken, "tools/list", {}, `${BASE}/mcp`);
    expect(wrongAudience.status).toBe(401);
  });
});

it("tools de escrita operam com as guardas da API", async () => {
  const { clientId, redirectUri } = await registerClient("agente-escrita");

  // projeto do usuário da sessão (dono — pode escrever)
  const created = await fetch(
    new Request(`${BASE}/api/projects`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Escrita MCP", templateKey: "vazio" }),
    }),
  );
  const { project } = (await created.json()) as { project: { id: string } };

  const { code, verifier } = await authorize(clientId, redirectUri, `${BASE}/mcp`, session.cookie);
  const issued = await token({
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: redirectUri,
    resource: `${BASE}/mcp`,
  });
  const bearer = issued.access_token as string;

  // cria duas tarefas (WBS renumera)
  const a = await callTool(bearer, "create_task", {
    projectId: project.id,
    name: "Tarefa A",
    start: Date.UTC(2026, 0, 5),
    finish: Date.UTC(2026, 0, 9),
    duration: 5 * 9 * 60 * 60 * 1000,
  });
  expect(JSON.stringify(a.body)).toContain("Tarefa A");
  const b = await callTool(bearer, "create_task", {
    projectId: project.id,
    name: "Tarefa B",
    afterTaskId: JSON.parse(
      (a.body.result as { content: Array<{ text: string }> }).content[0]!.text,
    ).task.id,
    start: Date.UTC(2026, 0, 12),
    finish: Date.UTC(2026, 0, 12),
    isMilestone: true,
  });
  expect(JSON.stringify(b.body)).toContain("Tarefa B");

  const taskA = JSON.parse(
    (a.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ).task as { id: string; outlineNumber: string };
  const taskB = JSON.parse(
    (b.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ).task as { id: string };

  // atualização e progresso
  const renamed = await callTool(bearer, "update_task", {
    projectId: project.id,
    taskId: taskA.id,
    patch: { name: "Tarefa A (v2)", priority: 700 },
  });
  expect(JSON.stringify(renamed.body)).toContain("Tarefa A (v2)");

  const progress = await callTool(bearer, "set_task_progress", {
    projectId: project.id,
    taskId: taskA.id,
    percentComplete: 40,
  });
  const progressTask = JSON.parse(
    (progress.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ).task as { percentComplete: number };
  expect(progressTask.percentComplete).toBe(40);

  // vínculo + cálculo do cronograma
  const link = await callTool(bearer, "link_tasks", {
    projectId: project.id,
    predecessorId: taskA.id,
    successorId: taskB.id,
    type: "fs",
  });
  expect(JSON.stringify(link.body)).toContain("predecessorId");

  const schedule = await callTool(bearer, "calculate_schedule", { projectId: project.id });
  expect(JSON.stringify(schedule.body)).toContain("criticalPath");

  // indentar B sob A
  const indented = await callTool(bearer, "reorder_tasks", {
    projectId: project.id,
    taskIds: [taskB.id],
    operation: "indent",
  });
  expect(JSON.stringify(indented.body)).not.toContain("error");

  // baseline
  const baseline = await callTool(bearer, "set_baseline", { projectId: project.id, name: "B1" });
  expect(JSON.stringify(baseline.body)).toContain("baselineId");

  // recurso + atribuição
  const resource = await callTool(bearer, "create_resource", {
    projectId: project.id,
    name: "Ana Souza",
  });
  expect(JSON.stringify(resource.body)).toContain("Ana Souza");
  const resourceId = JSON.parse(
    (resource.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ).name as string;
  void resourceId;

  /* --- leitor: catálogo sem escrita ---------------------------------- */
  const viewer = await seedSession(db, { name: "Leitora" });
  const shareRes = await fetch(
    new Request(`${BASE}/api/projects/${project.id}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: viewer.user.email, role: "viewer" }),
    }),
  );
  expect(shareRes.status).toBe(201);

  const viewerClient = await registerClient("agente-leitor");
  const viewerAuth = await authorize(
    viewerClient.clientId,
    viewerClient.redirectUri,
    `${BASE}/mcp/projects/${project.id}`,
    viewer.cookie,
  );
  const viewerToken = await token({
    grant_type: "authorization_code",
    code: viewerAuth.code,
    code_verifier: viewerAuth.verifier,
    client_id: viewerClient.clientId,
    redirect_uri: viewerClient.redirectUri,
    resource: `${BASE}/mcp/projects/${project.id}`,
  });
  const viewerBearer = viewerToken.access_token as string;
  const projectUrl = `${BASE}/mcp/projects/${project.id}`;

  const viewerTools = await rpc(viewerBearer, "tools/list", {}, projectUrl);
  const viewerNames = (
    (viewerTools.body.result as { tools: Array<{ name: string }> }).tools ?? []
  ).map((tool) => tool.name);
  expect(viewerNames).toContain("get_project");
  expect(viewerNames).not.toContain("create_task");
  expect(viewerNames).not.toContain("delete_project");

  // mesmo que chamasse, a escrita seria recusada
  const viewerWrite = await callTool(
    viewerBearer,
    "update_task",
    { projectId: project.id, taskId: taskA.id, patch: { name: "hackeado" } },
    projectUrl,
  );
  expect(viewerWrite.body.error ?? JSON.stringify(viewerWrite.body)).toBeTruthy();
  expect(JSON.stringify(viewerWrite.body)).toContain("error");

  // delete_project continua só do dono
  const memberDelete = await callTool(viewerBearer, "delete_project", { projectId: project.id }, projectUrl);
  expect(JSON.stringify(memberDelete.body)).toContain("error");
});
