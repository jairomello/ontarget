import { afterAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { createDb } from "../src/db/index";
import { createAuthedApp } from "./helpers/auth";

const TEST_ROOT = "/tmp/opencode/ontarget-tests";
mkdirSync(TEST_ROOT, { recursive: true });

const dir = mkdtempSync(path.join(TEST_ROOT, "comments-"));
const dbPath = path.join(dir, "comments.db");
const db = createDb(dbPath);
const { fetch } = await createAuthedApp(db);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function json(res: Response): Promise<any> {
  return res.json();
}

async function createProjectWithTask(): Promise<{ projectId: string; taskId: string }> {
  const created = await fetch(
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Projeto Comentários" }),
    }),
  );
  expect(created.status).toBe(201);
  const { project } = await json(created);

  const now = Date.now();
  const taskId = crypto.randomUUID();
  const synced = await fetch(
    new Request(`http://localhost/api/projects/${project.id}/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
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
              finish: now + 86_400_000,
              duration: 28_800_000,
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
      }),
    }),
  );
  expect(synced.status).toBe(200);
  return { projectId: project.id, taskId };
}

function commentsUrl(projectId: string, taskId: string, suffix = ""): string {
  return `http://localhost/api/projects/${projectId}/tasks/${taskId}/comments${suffix}`;
}

describe("comentários em tarefas", () => {
  it("cria, lista, curte, responde, edita e exclui", async () => {
    const { projectId, taskId } = await createProjectWithTask();

    // cria comentário raiz
    const created = await fetch(
      new Request(commentsUrl(projectId, taskId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "Primeiro comentário" }),
      }),
    );
    expect(created.status).toBe(201);
    const { comment } = await json(created);
    expect(comment.body).toBe("Primeiro comentário");
    expect(comment.author).toBeTruthy();
    expect(comment.createdAt).toBeGreaterThan(0);

    // lista
    const listed = await json(await fetch(new Request(commentsUrl(projectId, taskId))));
    expect(listed.data).toHaveLength(1);
    expect(listed.total).toBe(1);
    expect(listed.summary.commentsCount).toBe(1);

    // curte
    const liked = await json(
      await fetch(new Request(commentsUrl(projectId, taskId, `/${comment.id}/like`), { method: "PUT" })),
    );
    expect(liked.likesCount).toBe(1);
    expect(liked.likedByMe).toBe(true);

    // like idempotente
    const likedAgain = await json(
      await fetch(new Request(commentsUrl(projectId, taskId, `/${comment.id}/like`), { method: "PUT" })),
    );
    expect(likedAgain.likesCount).toBe(1);

    // descurte
    const unliked = await json(
      await fetch(new Request(commentsUrl(projectId, taskId, `/${comment.id}/like`), { method: "DELETE" })),
    );
    expect(unliked.likesCount).toBe(0);
    expect(unliked.likedByMe).toBe(false);

    // responde
    const replied = await fetch(
      new Request(commentsUrl(projectId, taskId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "Resposta", parentId: comment.id }),
      }),
    );
    expect(replied.status).toBe(201);
    const { comment: reply } = await json(replied);
    expect(reply.parentId).toBe(comment.id);

    // lista respostas
    const replies = await json(
      await fetch(new Request(commentsUrl(projectId, taskId, `/${comment.id}/replies`))),
    );
    expect(replies.data).toHaveLength(1);
    expect(replies.data[0].body).toBe("Resposta");

    // edita (autor)
    const edited = await fetch(
      new Request(commentsUrl(projectId, taskId, `/${comment.id}`), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "Comentário editado" }),
      }),
    );
    expect(edited.status).toBe(200);
    const { comment: updated } = await json(edited);
    expect(updated.body).toBe("Comentário editado");
    expect(updated.editedAt).toBeGreaterThan(0);

    // exclui (autor)
    const deleted = await fetch(
      new Request(commentsUrl(projectId, taskId, `/${comment.id}`), { method: "DELETE" }),
    );
    expect(deleted.status).toBe(200);

    // lista vazia (respostas removidas em cascata)
    const after = await json(await fetch(new Request(commentsUrl(projectId, taskId))));
    expect(after.data).toHaveLength(0);
    expect(after.summary.commentsCount).toBe(0);
  });

  it("recusa corpo vazio e acima do limite", async () => {
    const { projectId, taskId } = await createProjectWithTask();

    const empty = await fetch(
      new Request(commentsUrl(projectId, taskId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "   " }),
      }),
    );
    expect(empty.status).toBe(400);

    const tooLong = await fetch(
      new Request(commentsUrl(projectId, taskId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: "x".repeat(2001) }),
      }),
    );
    expect(tooLong.status).toBe(400);
  });

  it("responde 404 para tarefa inexistente", async () => {
    const { projectId } = await createProjectWithTask();
    const res = await fetch(
      new Request(commentsUrl(projectId, crypto.randomUUID())),
    );
    expect(res.status).toBe(404);
  });
});
