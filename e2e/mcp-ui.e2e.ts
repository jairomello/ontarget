import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";

/**
 * UI de integrações MCP (specs/mcp): guia de conexão por projeto (ribbon) e
 * conexão ampla + conexões ativas com revogação (perfil).
 */

test("ribbon Integrações mostra a URL travada do projeto", async ({ page, request }) => {
  const created = await request.post("/api/projects", {
    data: { name: `Integrações ${Date.now()}`, templateKey: "vazio" },
  });
  const { project } = (await created.json()) as { project: { id: string; name: string } };

  await page.goto(`/p/${project.id}`);
  await page.getByTestId("ribbon-tab-mcp").click();
  await page.getByTestId("ribbon-mcp-connect").click();

  const dialog = page.getByTestId("mcp-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("mcp-dialog-scope")).toContainText("restrita a este projeto");

  const url = await dialog.getByTestId("mcp-url").inputValue();
  expect(url).toContain(`/mcp/projects/${project.id}`);

  // snippets com a URL certa e botões de copiar
  await expect(dialog.getByTestId("mcp-snippet-opencode")).toContainText(
    `/mcp/projects/${project.id}`,
  );
  await dialog.getByTestId("mcp-copy-url").click();
  await expect(dialog.getByTestId("mcp-copy-url")).toHaveText("Copiado!");

  await dialog.getByTestId("mcp-dialog-close").click();
  await expect(dialog).toHaveCount(0);
});

test("perfil: conexão ampla e revogação de conexões OAuth", async ({ page, request }) => {
  await page.goto("/conta");
  await expect(page.getByTestId("mcp-connections")).toBeVisible();

  // guia da conexão ampla
  await page.getByTestId("mcp-connect-open").click();
  const dialog = page.getByTestId("mcp-dialog");
  await expect(dialog.getByTestId("mcp-dialog-scope")).toContainText("ampla");
  const url = await dialog.getByTestId("mcp-url").inputValue();
  expect(url.endsWith("/mcp")).toBe(true);
  await dialog.getByTestId("mcp-dialog-close").click();

  // cria uma conexão OAuth real (mini fluxo via API, com a sessão do teste)
  const register = await request.post("/api/oauth/mcp/register", {
    data: { client_name: "agente-e2e", redirect_uris: ["http://127.0.0.1:8765/callback"] },
  });
  expect(register.status()).toBe(201);
  const { client_id: clientId } = (await register.json()) as { client_id: string };

  const verifier = "verificador-e2e-bem-longo-para-pkce";
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const origin = new URL(page.url()).origin;
  const validate = await request.get(
    `/api/oauth/mcp/authorize/validate?client_id=${clientId}` +
      `&redirect_uri=${encodeURIComponent("http://127.0.0.1:8765/callback")}` +
      `&code_challenge=${challenge}&code_challenge_method=S256` +
      `&scope=read%20write&resource=${encodeURIComponent(`${origin}/mcp`)}`,
  );
  expect(validate.status()).toBe(200);

  const approve = await request.post("/api/oauth/mcp/authorize/approve", {
    data: {
      client_id: clientId,
      redirect_uri: "http://127.0.0.1:8765/callback",
      code_challenge: challenge,
      scope: "read write",
      resource: `${origin}/mcp`,
      state: "e2e",
    },
  });
  expect(approve.status()).toBe(200);
  const { redirectUrl } = (await approve.json()) as { redirectUrl: string };
  const code = new URL(redirectUrl).searchParams.get("code")!;

  // a conexão nasce na troca do código por tokens
  const exchanged = await request.post("/api/oauth/mcp/token", {
    data: {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: "http://127.0.0.1:8765/callback",
      resource: `${origin}/mcp`,
    },
  });
  expect(exchanged.status()).toBe(200);

  await page.reload();
  await expect(page.getByTestId("mcp-grants")).toBeVisible();
  const row = page.getByTestId("mcp-grant-row").first();
  await expect(row).toContainText("agente-e2e");
  await expect(row.getByTestId("mcp-grant-last-used")).toContainText("nunca usada");

  // revogação
  await row.getByTestId("mcp-grant-revoke").click();
  await expect(page.getByTestId("mcp-grants-empty")).toBeVisible();
});
