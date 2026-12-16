import { expect, test } from "@playwright/test";

/** Coleta erros de console e erros não tratados da página. */
function collectPageErrors(page: import("@playwright/test").Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${String(error)}`));
  return errors;
}

test("a home carrega com o shell completo e sem erro de console", async ({ page }) => {
  const errors = collectPageErrors(page);

  await page.goto("/");

  await expect(page.getByTestId("app-shell")).toBeVisible();
  await expect(page.getByTestId("app-bar")).toBeVisible();
  // fora de projeto a barra de comandos não existe (escopo de projeto)
  await expect(page.getByTestId("command-bar")).toHaveCount(0);
  await expect(page.getByTestId("status-bar")).toBeVisible();
  await expect(page.getByTestId("portfolio")).toBeVisible();
  await expect(page.getByTestId("brand")).toHaveText("ontarget");
  // na home não há o que voltar
  await expect(page.getByTestId("back-to-projects")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("as rotas do aplicativo respondem sem erro de console", async ({ page, request }) => {
  const errors = collectPageErrors(page);

  const created = await request.post("/api/projects", {
    data: { name: `Rota E2E ${Date.now()}` },
  });
  expect(created.status()).toBe(201);
  const { project } = (await created.json()) as { project: { id: string } };

  await page.goto(`/p/${project.id}`);
  await expect(page.getByTestId("workspace")).toBeVisible();
  await expect(page.getByTestId("workspace")).toHaveAttribute(
    "data-project-id",
    project.id,
  );
  // dentro do projeto a barra de comandos aparece
  await expect(page.getByTestId("command-bar")).toBeVisible();

  // volta para a lista de projetos pelo link sob a marca
  await expect(page.getByTestId("back-to-projects")).toBeVisible();
  await page.getByTestId("back-to-projects").click();
  await expect(page.getByTestId("portfolio")).toBeVisible();

  expect(errors).toEqual([]);
});

test("o rodapé trunca em telas estreitas, sem quebrar linha", async ({ page }) => {
  await page.goto("/");
  await page.setViewportSize({ width: 680, height: 500 });

  const statusBar = page.getByTestId("status-bar");
  const box = (await statusBar.boundingBox())!;
  // altura fixa de 30px: nada quebra para a segunda linha
  expect(box.height).toBeLessThanOrEqual(31);

  // cada item permanece em uma única linha (mesmo truncado)
  for (const testId of ["status-focus", "status-save", "status-schedule"]) {
    const itemBox = (await page.getByTestId(testId).boundingBox())!;
    expect(itemBox.height, testId).toBeLessThanOrEqual(18);
  }

  // itens truncados expõem o texto completo como hint
  await expect(page.getByTestId("status-focus")).toHaveAttribute("title", /Foco: /);
  await expect(page.getByTestId("status-save")).toHaveAttribute("title", /.+/);
  await expect(page.getByTestId("status-schedule")).toHaveAttribute("title", /Cálculo/);
  await expect(page.getByTestId("details-toggle")).toHaveAttribute("title", "Detalhes");
});

test("trocar tema reflete nos atributos do documento", async ({ page }) => {
  const errors = collectPageErrors(page);

  await page.goto("/");
  // O tema mora no menu de perfil (specs/ui-shell).
  await page.getByTestId("profile-menu").click();
  await page.getByTestId("theme-select").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  expect(errors).toEqual([]);
});
