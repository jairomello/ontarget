import { expect, test } from "@playwright/test";

/**
 * Administração da plataforma (specs/admin): entradas para administradores,
 * gestão de usuários (convite, papel, reset de senha) e guarda de acesso —
 * membros não veem a entrada nem passam pela API.
 */

test("admin edita nome, e-mail e situação do usuário", async ({ page, request }) => {
  const invited = await request.post("/api/admin/users", {
    data: { email: `editar-${Date.now()}@ontarget.local`, name: "Nome Antigo", role: "member" },
  });
  expect(invited.status()).toBe(201);
  const body = (await invited.json()) as { user: { email: string }; password: string };

  await page.goto("/admin/usuarios");
  await expect(page.getByTestId("admin-users")).toBeVisible();

  const row = page.locator(
    `[data-testid="admin-user-row"][data-email="${body.user.email}"]`,
  );
  await expect(row).toBeVisible();
  // quem nunca entrou mostra "nunca"
  await expect(row.getByTestId("admin-user-last-login")).toHaveText("nunca");

  // edição de nome e e-mail
  const newEmail = `editado-${Date.now()}@ontarget.local`;
  await row.getByTestId("admin-user-name").fill("Nome Novo");
  await row.getByTestId("admin-user-email").fill(newEmail);
  await row.getByTestId("admin-user-save").click();

  const edited = page.locator(
    `[data-testid="admin-user-row"][data-email="${newEmail}"]`,
  );
  await expect(edited).toBeVisible();
  await expect(edited.getByTestId("admin-user-name")).toHaveValue("Nome Novo");

  // com a senha original, o login funciona
  const before = await request.post("/api/auth/login", {
    data: { email: newEmail, password: body.password },
  });
  expect(before.status()).toBe(200);

  // a foto troca clicando no próprio avatar (input embutido no label)
  await edited.getByTestId("admin-user-avatar").setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(edited.locator("img")).toBeVisible();

  // desativação
  await edited.getByTestId("admin-user-active").uncheck();
  await edited.getByTestId("admin-user-save").click();
  await expect(edited.getByTestId("admin-user-active")).not.toBeChecked();

  // a conta desativada não entra mais, mesmo com a senha correta
  const after = await request.post("/api/auth/login", {
    data: { email: newEmail, password: body.password },
  });
  expect(after.status()).toBe(401);
  const denied = (await after.json()) as { error: { code: string } };
  expect(denied.error.code).toBe("inactive_account");
});

test("admin: entradas, usuários, convite e reset de senha", async ({ page, request }) => {
  await page.goto("/");

  // entrada no portfólio e no menu de perfil
  await expect(page.getByTestId("admin-open")).toBeVisible();
  await page.getByTestId("profile-menu").click();
  await expect(page.getByTestId("profile-menu-admin")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByTestId("admin-open").click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("admin-page")).toBeVisible();

  // lista de usuários
  await page.getByTestId("admin-nav-usuarios").click();
  await expect(page.getByTestId("admin-users")).toBeVisible();
  expect(await page.getByTestId("admin-user-row").count()).toBeGreaterThanOrEqual(1);

  // convite: senha temporária exibida uma única vez
  await page.getByTestId("admin-invite-email").fill("convidado@ontarget.local");
  await page.getByTestId("admin-invite-name").fill("Convidado");
  await page.getByTestId("admin-invite-submit").click();
  const secret = page.getByTestId("admin-generated-password");
  await expect(secret).toBeVisible();
  await expect(secret).toContainText("convidado@ontarget.local");
  const invitePassword = (await secret.locator("code").textContent())!.trim();
  expect(invitePassword.length).toBeGreaterThanOrEqual(10);
  const guestRow = page.locator('[data-testid="admin-user-row"][data-email="convidado@ontarget.local"]');
  await expect(guestRow).toBeVisible();
  await guestRow.getByTestId("admin-user-reset").click();
  await expect(secret).toBeVisible();
  const resetPassword = (await secret.locator("code").textContent())!.trim();
  expect(resetPassword.length).toBeGreaterThanOrEqual(10);

  // papel do convidado pode virar admin
  await guestRow.getByTestId("admin-user-role").selectOption("admin");
  await expect(guestRow.getByTestId("admin-user-role")).toHaveValue("admin");

  // o servidor continua respondendo a superfície de admin para o admin
  const users = await request.get("/api/admin/users");
  expect(users.status()).toBe(200);
});

test("membro não vê a entrada nem acessa a administração", async ({ browser, request }) => {
  // cria um membro via API de admin
  const invited = await request.post("/api/admin/users", {
    data: { email: `member-${Date.now()}@ontarget.local`, name: "Member", role: "member" },
  });
  expect(invited.status()).toBe(201);
  const inviteBody = (await invited.json()) as { user: { email: string }; password: string };

  const context = await browser.newContext();
  const page = await context.newPage();
  // login pela API: o cookie da sessão é compartilhado com a página
  const login = await context.request.post("/api/auth/login", {
    data: { email: inviteBody.user.email, password: inviteBody.password },
  });
  expect(login.status()).toBe(200);
  await page.goto("/");

  // sem entrada no portfólio nem no menu de perfil
  await expect(page.getByTestId("admin-open")).toHaveCount(0);
  await page.getByTestId("profile-menu").click();
  await expect(page.getByTestId("profile-menu-admin")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // rota direta mostra acesso restrito
  await page.goto("/admin");
  await expect(page.getByTestId("admin-denied")).toBeVisible();

  // e a API responde 403
  const forbidden = await context.request.get("/api/admin/users");
  expect(forbidden.status()).toBe(403);

  await context.close();
});
