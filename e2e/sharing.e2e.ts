import { expect, test } from "@playwright/test";

/**
 * Compartilhamento de projetos (specs/sharing): papéis editor/leitor,
 * portfólio com Meus/Compartilhados, selo nos cards e guarda de escrita.
 */

test("compartilhar projeto: leitor vê, não escreve; editor escreve", async ({
  page,
  request,
  browser,
}) => {
  // projeto do admin (dono)
  const created = await request.post("/api/projects", {
    data: { name: `Compartilhado ${Date.now()}`, templateKey: "vazio" },
  });
  expect(created.status()).toBe(201);
  const { project } = (await created.json()) as { project: { id: string; name: string } };

  // convidado (member) via admin
  const invited = await request.post("/api/admin/users", {
    data: { email: `leitor-${Date.now()}@ontarget.local`, name: "Leitor Silva", role: "member" },
  });
  expect(invited.status()).toBe(201);
  const inviteBody = (await invited.json()) as { user: { email: string }; password: string };

  /* --- dono compartilha como leitor ------------------------------------- */
  await page.goto("/");
  const card = page.locator(`[data-testid="portfolio-card"][data-project-id="${project.id}"]`);
  await card.getByTestId("project-share").click();
  await expect(page.getByTestId("share-dialog")).toBeVisible();
  await page.getByTestId("share-email").fill(inviteBody.user.email);
  await page.getByTestId("share-role").selectOption("viewer");
  await page.getByTestId("share-submit").click();
  await expect(page.getByTestId("share-notice")).toContainText("Acesso concedido");

  const memberRow = page
    .getByTestId("share-member")
    .filter({ hasText: inviteBody.user.email });
  await expect(memberRow.getByTestId("share-member-role")).toHaveValue("viewer");
  await page.getByTestId("share-close").click();

  /* --- membro entra e vê o projeto compartilhado ------------------------- */
  const context = await browser.newContext();
  const memberPage = await context.newPage();
  const login = await context.request.post("/api/auth/login", {
    data: { email: inviteBody.user.email, password: inviteBody.password },
  });
  expect(login.status()).toBe(200);

  await memberPage.goto("/");
  await memberPage.getByTestId("portfolio-scope").selectOption("shared");
  const memberCard = memberPage.locator(
    `[data-testid="portfolio-card"][data-project-id="${project.id}"]`,
  );
  await expect(memberCard).toBeVisible();
  await expect(memberCard.getByTestId("project-shared")).toHaveText("Compartilhado · Leitor");

  // sem projetos próprios, "Só meus" fica vazio
  await memberPage.getByTestId("portfolio-scope").selectOption("mine");
  await expect(memberPage.getByTestId("portfolio-empty")).toBeVisible();

  /* --- leitor não escreve (403 no servidor) ------------------------------ */
  await memberPage.getByTestId("portfolio-scope").selectOption("shared");
  await memberCard.getByTestId("project-link").click();
  await expect(memberPage.getByTestId("workspace")).toBeVisible();

  const write = await context.request.post(`/api/projects/${project.id}/sync`, {
    data: { upserts: {} },
  });
  expect(write.status()).toBe(403);

  const read = await context.request.get(`/api/projects/${project.id}`);
  expect(read.status()).toBe(200);

  /* --- dono promove a editor e o membro escreve -------------------------- */
  await card.getByTestId("project-share").click();
  await memberRow.getByTestId("share-member-role").selectOption("editor");
  await expect(memberRow.getByTestId("share-member-role")).toHaveValue("editor");
  await page.getByTestId("share-close").click();

  const writeNow = await context.request.post(`/api/projects/${project.id}/sync`, {
    data: { upserts: {} },
  });
  expect(writeNow.status()).toBe(200);

  /* --- remoção do acesso ------------------------------------------------ */
  await card.getByTestId("project-share").click();
  await memberRow.getByTestId("share-member-remove").click();
  await expect(page.getByTestId("share-member").filter({ hasText: inviteBody.user.email })).toHaveCount(0);
  await page.getByTestId("share-close").click();

  const gone = await context.request.get(`/api/projects/${project.id}`);
  expect(gone.status()).toBe(404);

  await context.close();
});

test("não dono não encontra o botão de compartilhar nem exclui", async ({ request, browser }) => {
  const created = await request.post("/api/projects", {
    data: { name: `Dono ${Date.now()}`, templateKey: "vazio" },
  });
  const { project } = (await created.json()) as { project: { id: string } };

  const invited = await request.post("/api/admin/users", {
    data: { email: `editor-${Date.now()}@ontarget.local`, name: "Editor", role: "member" },
  });
  const inviteBody = (await invited.json()) as { user: { email: string; id: string }; password: string };

  // adiciona como editor
  const added = await request.post(`/api/projects/${project.id}/members`, {
    data: { email: inviteBody.user.email, role: "editor" },
  });
  expect(added.status()).toBe(201);

  const context = await browser.newContext();
  const page = await context.newPage();
  const login = await context.request.post("/api/auth/login", {
    data: { email: inviteBody.user.email, password: inviteBody.password },
  });
  expect(login.status()).toBe(200);

  await page.goto("/");
  const card = page.locator(`[data-testid="portfolio-card"][data-project-id="${project.id}"]`);
  await expect(card).toBeVisible();
  // editor não vê Compartilhar nem Excluir
  await expect(card.getByTestId("project-share")).toHaveCount(0);
  await expect(card.getByTestId("project-shared")).toHaveText("Compartilhado · Editor");

  // e o servidor recusa a exclusão
  const removed = await context.request.delete(`/api/projects/${project.id}`);
  expect(removed.status()).toBe(403);

  await context.close();
});
