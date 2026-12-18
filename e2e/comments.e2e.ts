import { expect, test } from "@playwright/test";

/**
 * Comentários em tarefas (specs/task-comments): criar, listar, curtir,
 * responder, editar, excluir e validação.
 */

const DAY = 86_400_000;
const WORKDAY = 9 * 60 * 60 * 1000;

async function seed(request: any): Promise<{ projectId: string; taskId: string }> {
  const created = await request.post("/api/projects", { data: { name: `Comentários E2E ${Date.now()}` } });
  expect(created.status()).toBe(201);
  const { project } = (await created.json()) as { project: { id: string } };

  const now = Date.now();
  const taskId = `e2e-c-${Date.now().toString(36)}`;
  const synced = await request.post(`/api/projects/${project.id}/sync`, {
    data: {
      upserts: {
        tasks: [
          {
            id: taskId,
            projectId: project.id,
            parentId: null,
            outlineLevel: 0,
            outlineNumber: "1",
            sortOrder: 0,
            name: "Tarefa com comentários",
            start: now,
            finish: now + 2 * DAY,
            duration: 3 * WORKDAY,
            durationUnit: "day",
            percentComplete: 0,
            isSummary: false,
            isMilestone: false,
            isInactive: false,
            schedulingMode: "auto",
            taskType: "fixed_duration",
            effortDriven: true,
            priority: 500,
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    },
  });
  expect(synced.status()).toBe(200);
  return { projectId: project.id, taskId };
}

test("criar, listar, curtir, responder, editar e excluir comentários", async ({ page, request }) => {
  const { projectId, taskId } = await seed(request);
  await page.goto(`/p/${projectId}`);
  await expect(page.getByTestId("gantt")).toBeVisible();

  // seleciona tarefa e abre detalhes
  await page.getByTestId("task-row").first().click();
  await page.getByTestId("details-toggle").click();
  await expect(page.getByTestId("task-form")).toBeVisible();

  // seção de comentários visível
  await expect(page.getByTestId("comments-section")).toBeVisible();

  // cria comentário
  await page.getByTestId("comment-composer").fill("Primeiro comentário E2E");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-item").first()).toContainText("Primeiro comentário E2E");

  // curte
  await page.getByTestId("comment-like").first().click();
  await expect(page.getByTestId("comment-like").first()).toHaveAttribute("aria-pressed", "true");

  // responde
  await page.getByTestId("comment-reply").first().click();
  await page.getByTestId("comment-reply-composer").fill("Resposta E2E");
  await page.getByRole("button", { name: "Responder" }).last().click();
  await expect(page.getByTestId("comment-item").nth(1)).toContainText("Resposta E2E");

  // edita (autor)
  await page.getByTestId("comment-edit").first().click();
  await page.getByTestId("comment-edit-composer").fill("Comentário editado E2E");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByTestId("comment-item").first()).toContainText("Comentário editado E2E");

  // exclui
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByTestId("comment-delete").first().click();
  await expect(page.getByTestId("comments-empty")).toBeVisible();
});

test("validação de corpo vazio", async ({ page, request }) => {
  const { projectId } = await seed(request);
  await page.goto(`/p/${projectId}`);
  await expect(page.getByTestId("gantt")).toBeVisible();

  await page.getByTestId("task-row").first().click();
  await page.getByTestId("details-toggle").click();
  await expect(page.getByTestId("task-form")).toBeVisible();

  // botão desabilitado com corpo vazio
  await expect(page.getByTestId("comment-submit")).toBeDisabled();

  // preenche e verifica que habilita
  await page.getByTestId("comment-composer").fill("x");
  await expect(page.getByTestId("comment-submit")).toBeEnabled();
});
