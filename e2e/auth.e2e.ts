import { expect, test } from "@playwright/test";

/**
 * Fluxos de entrada (specs/user-auth): bloqueio sem sessão, senha errada,
 * login e logout. Não há autocadastro — o acesso é somente por convite.
 *
 * O `globalSetup` já criou a conta e gravou a sessão em `e2e/.auth/user.json`;
 * os casos abaixo desligam a sessão com `test.use` e criam a própria.
 */

const EMAIL = "e2e@ontarget.local";
const PASSWORD = "senha-e2e-bem-longa";

test.describe("sem sessão", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a home é bloqueada e o login preserva a rota pedida", async ({ page }) => {
    await page.goto("/p/qualquer");

    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByTestId("login-email")).toBeVisible();
    await expect(page.getByTestId("app-shell")).toHaveCount(0);
  });

  test("senha errada mostra a mensagem genérica do servidor", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(EMAIL);
    await page.getByTestId("login-password").fill("senha-completamente-errada");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-error")).toHaveText("E-mail ou senha incorretos");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login válido entra e devolve à rota pretendida", async ({ page }) => {
    await page.goto("/p/qualquer");
    await expect(page).toHaveURL(/\/login\?next=/);

    await page.getByTestId("login-email").fill(EMAIL);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/p\/qualquer/);
    await expect(page.getByTestId("app-shell")).toBeVisible();
  });

  test("o login não oferece autocadastro", async ({ page }) => {
    await page.goto("/login");

    await expect(page.getByText("Criar a primeira conta")).toHaveCount(0);
    await expect(page.getByRole("link")).toHaveCount(0);
    await expect(page.getByText(/somente por convite/i)).toBeVisible();
  });

  test("login cria sessão que volta a proteger as rotas", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(EMAIL);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("app-shell")).toBeVisible();

    // A sessão vale para novas navegações no mesmo contexto.
    await page.goto("/");
    await expect(page.getByTestId("app-shell")).toBeVisible();

    // Logout encerra a sessão no servidor.
    const response = await page.request.post("/api/auth/logout");
    expect(response.ok()).toBe(true);

    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByTestId("app-shell")).toHaveCount(0);
  });
});

test.describe("com sessão", () => {
  test("a conta do E2E está autenticada", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("app-shell")).toBeVisible();
    await expect(page.getByTestId("brand")).toHaveText("ontarget");
  });
});
