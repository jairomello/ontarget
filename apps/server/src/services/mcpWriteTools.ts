import { eq } from "drizzle-orm";
import {
  deleteSubtree,
  indent,
  insertChild,
  insertSibling,
  moveWithinLevel,
  outdent,
  renumber,
  type WbsNode,
  type WbsInsertResult,
  type WbsErrorCode,
} from "@ontarget/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { newId } from "@ontarget/shared";
import type { Db } from "../db/index";
import * as t from "../db/schema";
import { getUserByEmail } from "./accounts";
import { applySync, SyncError, type SyncBatch } from "./sync";
import { deleteProject, updateProject, type UpdateProjectInput } from "./projects";
import { canWrite, removeMember, upsertMember, type ProjectRole } from "./sharing";
import { scopeAllows } from "./mcpOAuth";
import type { McpContext, ToolOutput } from "./mcpTools";
import { fail, ok, resolveProject } from "./mcpTools";

/**
 * Tools de escrita do MCP (specs/mcp): mutações idempotentes por cima do
 * mesmo `applySync` da API e das operações estruturais puras do core WBS.
 * Registradas apenas quando o papel permite escrita — conexões de leitor não
 * as recebem no catálogo.
 */

/** Campos de tarefa que o agente pode alterar (allowlist explícita). */
const TASK_PATCH_FIELDS = [
  "name",
  "notes",
  "isMilestone",
  "isInactive",
  "schedulingMode",
  "taskType",
  "effortDriven",
  "constraintType",
  "constraintDate",
  "deadline",
  "manualStart",
  "manualFinish",
  "manualDuration",
  "start",
  "finish",
  "duration",
  "durationUnit",
  "work",
  "cost",
  "fixedCost",
  "actualStart",
  "actualFinish",
  "actualDuration",
  "actualWork",
  "actualCost",
  "percentComplete",
  "physicalPercent",
  "durationEstimated",
  "priority",
  "calendarId",
  "wbsCode",
] as const;

function wbsNodesOf(db: Db, projectId: string): { nodes: WbsNode[]; rows: t.Task[] } {
  const rows = db
    .select()
    .from(t.tasks)
    .where(eq(t.tasks.projectId, projectId))
    .all()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const nodes: WbsNode[] = rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    sortOrder: row.sortOrder ?? 0,
    outlineLevel: row.outlineLevel ?? 0,
    outlineNumber: row.outlineNumber ?? "",
  }));
  return { nodes, rows };
}

/** Persiste a árvore alterada: linhas completas (nada de upsert parcial). */
function persistTree(
  db: Db,
  projectId: string,
  rows: t.Task[],
  result: { nodes: WbsNode[]; changed: string[] },
  extraIds: string[] = [],
): void {
  const byId = new Map(rows.map((row) => [row.id, row]));
  // `sortOrder` no banco é o índice global do pré-ordem (como a web grava)
  const orderIndex = new Map(result.nodes.map((node, index) => [node.id, index]));
  const touched = new Set([...result.changed, ...extraIds]);
  const upserts: t.Task[] = [];
  for (const node of result.nodes) {
    const row = byId.get(node.id);
    if (!row) continue;
    const sortOrder = orderIndex.get(node.id) ?? row.sortOrder;
    const moved =
      touched.has(node.id) ||
      row.parentId !== node.parentId ||
      row.sortOrder !== sortOrder ||
      row.outlineLevel !== node.outlineLevel ||
      row.outlineNumber !== node.outlineNumber;
    if (!moved) continue;
    upserts.push({
      ...row,
      parentId: node.parentId,
      sortOrder,
      outlineLevel: node.outlineLevel,
      outlineNumber: node.outlineNumber,
      updatedAt: Date.now(),
    });
  }
  if (upserts.length === 0) return;
  applySync(db, projectId, { upserts: { tasks: upserts } } as SyncBatch);
}

function errorMessage(error: unknown): ToolOutput {
  if (error instanceof SyncError) return fail(error.code, error.message);
  return fail(
    "internal_error",
    error instanceof Error ? error.message : "Falha ao aplicar a operação",
  );
}

/** Registra as tools de escrita; conexões de leitor não as recebem. */
export function registerWriteTools(
  server: McpServer,
  ctx: McpContext,
  lockedRole: ProjectRole | null,
): void {
  const canRegister =
    scopeAllows(ctx.scope, "write") &&
    (!ctx.lockedProjectId || (lockedRole !== null && canWrite(lockedRole)));
  if (!canRegister) return;

  /* ------------------------------------------------------ estrutura ---- */

  server.registerTool(
    "create_task",
    {
      description:
        "Cria uma tarefa no projeto (por padrão no fim da raiz; `parentId` cria como filha e `afterTaskId` posiciona logo depois de outra tarefa).",
      inputSchema: {
        projectId: z.string().optional(),
        name: z.string().min(1),
        parentId: z.string().optional(),
        afterTaskId: z.string().optional(),
        isMilestone: z.boolean().optional(),
        schedulingMode: z.enum(["auto", "manual"]).optional(),
        start: z.number().optional(),
        finish: z.number().optional(),
        duration: z.number().optional(),
      },
    },
    async ({ projectId: requested, name, parentId, afterTaskId, isMilestone, schedulingMode, start, finish, duration }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const { nodes, rows } = wbsNodesOf(ctx.db, access.projectId);
        const now = Date.now();
        const id = newId();
        const row: t.Task = {
          id,
          projectId: access.projectId,
          parentId: parentId ?? null,
          outlineLevel: 0,
          outlineNumber: "",
          sortOrder: 0,
          name,
          notes: null,
          isSummary: false,
          isMilestone: isMilestone ?? false,
          isInactive: false,
          schedulingMode: schedulingMode ?? "auto",
          isPlaceholder: false,
          taskType: "fixed_duration",
          effortDriven: true,
          constraintType: null,
          constraintDate: null,
          deadline: null,
          manualStart: null,
          manualFinish: null,
          manualDuration: null,
          start: start ?? null,
          finish: finish ?? null,
          duration: duration ?? null,
          durationUnit: "day",
          work: null,
          cost: null,
          fixedCost: null,
          actualStart: null,
          actualFinish: null,
          actualDuration: null,
          actualWork: null,
          actualCost: null,
          percentComplete: 0,
          physicalPercent: null,
          durationEstimated: true,
          priority: 500,
          calendarId: null,
          wbsCode: null,
          recurrence: null,
          segments: null,
          createdAt: now,
          updatedAt: now,
        };

        const placeholder: WbsNode = {
          id,
          parentId: parentId ?? null,
          sortOrder: 0,
          outlineLevel: 0,
          outlineNumber: "",
        };

        let result: WbsInsertResult | { ok: false; error: WbsErrorCode };
        if (afterTaskId) {
          result = insertSibling(nodes, afterTaskId, "below", id);
        } else if (parentId) {
          const siblings = nodes.filter((node) => node.parentId === parentId);
          const anchor = siblings[siblings.length - 1]?.id;
          result = anchor
            ? insertSibling(nodes, anchor, "below", id)
            : insertChild(nodes, parentId, id);
        } else {
          const roots = nodes.filter((node) => node.parentId === null);
          const anchor = roots[roots.length - 1]?.id;
          result = anchor
            ? insertSibling(nodes, anchor, "below", id)
            : {
                ok: true,
                nodes: renumber([...nodes, placeholder]),
                changed: [id],
                parentId: null,
                sortOrder: 0,
                outlineLevel: 0,
                outlineNumber: "",
              };
        }
        if (!result.ok) return fail(result.error, "Posição inválida para a nova tarefa");

        const finalIndex = result.nodes.findIndex((node) => node.id === id);
        const finalNode = result.nodes[finalIndex]!;
        const created: t.Task = {
          ...row,
          parentId: finalNode.parentId ?? null,
          sortOrder: finalIndex,
          outlineLevel: finalNode.outlineLevel,
          outlineNumber: finalNode.outlineNumber,
        };
        applySync(ctx.db, access.projectId, { upserts: { tasks: [created] } });
        persistTree(ctx.db, access.projectId, [...rows, created], result, [id]);
        return ok({ task: created, changed: result.changed });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "update_task",
    {
      description:
        "Atualiza campos de uma tarefa (nome, notas, datas, duração, progresso, restrições, prioridade etc.). Só os campos informados mudam.",
      inputSchema: {
        projectId: z.string().optional(),
        taskId: z.string(),
        patch: z.record(z.string(), z.unknown()),
      },
    },
    async ({ projectId: requested, taskId, patch }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const row = ctx.db.select().from(t.tasks).where(eq(t.tasks.id, taskId)).get();
        if (!row || row.projectId !== access.projectId) return fail("not_found", "Tarefa não encontrada");

        const allowed = new Set<string>(TASK_PATCH_FIELDS);
        const merged: t.Task = { ...row, updatedAt: Date.now() };
        for (const [key, value] of Object.entries(patch)) {
          if (!allowed.has(key)) return fail("invalid_args", `Campo não permitido: ${key}`);
          (merged as unknown as Record<string, unknown>)[key] = value;
        }
        applySync(ctx.db, access.projectId, { upserts: { tasks: [merged] } });
        return ok({ task: merged });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "set_task_progress",
    {
      description: "Define o percentual concluído de uma tarefa (0–100).",
      inputSchema: {
        projectId: z.string().optional(),
        taskId: z.string(),
        percentComplete: z.number().min(0).max(100),
      },
    },
    async ({ projectId: requested, taskId, percentComplete }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const row = ctx.db.select().from(t.tasks).where(eq(t.tasks.id, taskId)).get();
        if (!row || row.projectId !== access.projectId) return fail("not_found", "Tarefa não encontrada");
        const merged: t.Task = { ...row, percentComplete, updatedAt: Date.now() };
        applySync(ctx.db, access.projectId, { upserts: { tasks: [merged] } });
        return ok({ task: merged });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "reorder_tasks",
    {
      description:
        "Move tarefas na estrutura WBS: `up`/`down` (entre irmãos), `indent` (torna filha do anterior) ou `outdent` (promove um nível).",
      inputSchema: {
        projectId: z.string().optional(),
        taskIds: z.array(z.string()).min(1),
        operation: z.enum(["up", "down", "indent", "outdent"]),
      },
    },
    async ({ projectId: requested, taskIds, operation }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const { nodes, rows } = wbsNodesOf(ctx.db, access.projectId);
        const result =
          operation === "indent"
            ? indent(nodes, taskIds)
            : operation === "outdent"
              ? outdent(nodes, taskIds)
              : moveWithinLevel(nodes, taskIds[0]!, operation);
        if (!result.ok) return fail(result.error, "Movimento inválido na estrutura WBS");
        persistTree(ctx.db, access.projectId, rows, result);
        return ok({ changed: result.changed });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "delete_task",
    {
      description:
        "Exclui uma tarefa e toda a sua subárvore, limpando vínculos, atribuições e valores de campos personalizados ligados.",
      inputSchema: { projectId: z.string().optional(), taskId: z.string() },
    },
    async ({ projectId: requested, taskId }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const { nodes, rows } = wbsNodesOf(ctx.db, access.projectId);
        const before = new Set(nodes.map((node) => node.id));
        const result = deleteSubtree(nodes, [taskId]);
        if (!result.ok) return fail(result.error, "Tarefa não encontrada");
        const removed = [...before].filter((id) => !result.nodes.some((node) => node.id === id));

        const links = ctx.db
          .select()
          .from(t.taskLinks)
          .where(eq(t.taskLinks.projectId, access.projectId))
          .all()
          .filter((link) => removed.includes(link.predecessorId) || removed.includes(link.successorId));
        const assignments = ctx.db
          .select()
          .from(t.assignments)
          .where(eq(t.assignments.projectId, access.projectId))
          .all()
          .filter((entry) => removed.includes(entry.taskId));
        const values = ctx.db
          .select()
          .from(t.customFieldValues)
          .all()
          .filter((entry) => removed.includes(entry.entityId));

        applySync(ctx.db, access.projectId, {
          deletes: {
            tasks: removed,
            task_links: links.map((link) => link.id),
            assignments: assignments.map((entry) => entry.id),
            custom_field_values: values.map((entry) => [entry.fieldId, entry.entityId] as [string, string]),
          },
        } as SyncBatch);
        persistTree(ctx.db, access.projectId, rows, result);
        return ok({ removed });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  /* ------------------------------------------------------ vínculos ----- */

  server.registerTool(
    "link_tasks",
    {
      description:
        "Cria um vínculo de precedência entre tarefas (fs/ss/ff/sf, com lag em ms). Idempotente: o mesmo par+tipo não duplica.",
      inputSchema: {
        projectId: z.string().optional(),
        predecessorId: z.string(),
        successorId: z.string(),
        type: z.enum(["fs", "ss", "ff", "sf"]).optional(),
        lagMs: z.number().optional(),
      },
    },
    async ({ projectId: requested, predecessorId, successorId, type, lagMs }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const id = newId();
        applySync(ctx.db, access.projectId, {
          upserts: {
            task_links: [
              {
                id,
                projectId: access.projectId,
                predecessorId,
                successorId,
                type: type ?? "fs",
                lagMs: lagMs ?? 0,
                crossProjectRef: null,
              },
            ],
          },
        });
        return ok({ link: { id, predecessorId, successorId, type: type ?? "fs", lagMs: lagMs ?? 0 } });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "unlink_tasks",
    {
      description: "Remove o vínculo de precedência entre duas tarefas (pelo tipo informado, padrão fs).",
      inputSchema: {
        projectId: z.string().optional(),
        predecessorId: z.string(),
        successorId: z.string(),
        type: z.enum(["fs", "ss", "ff", "sf"]).optional(),
      },
    },
    async ({ projectId: requested, predecessorId, successorId, type }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const link = ctx.db
        .select()
        .from(t.taskLinks)
        .where(eq(t.taskLinks.projectId, access.projectId))
        .all()
        .find(
          (entry) =>
            entry.predecessorId === predecessorId &&
            entry.successorId === successorId &&
            entry.type === (type ?? "fs"),
        );
      if (!link) return fail("not_found", "Vínculo não encontrado");
      applySync(ctx.db, access.projectId, { deletes: { task_links: [link.id] } } as SyncBatch);
      return ok({ removed: link.id });
    },
  );

  /* ------------------------------------------------------ recursos ----- */

  server.registerTool(
    "create_resource",
    {
      description: "Cria um recurso (pessoa, material ou custo) no projeto.",
      inputSchema: {
        projectId: z.string().optional(),
        name: z.string().min(1),
        type: z.enum(["work", "material", "cost", "budget"]).optional(),
        initials: z.string().optional(),
        email: z.string().optional(),
        maxUnits: z.number().optional(),
        standardRate: z.number().optional(),
      },
    },
    async ({ projectId: requested, name, type, initials, email, maxUnits, standardRate }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const now = Date.now();
        applySync(ctx.db, access.projectId, {
          upserts: {
            resources: [
              {
                id: newId(),
                projectId: access.projectId,
                teamId: null,
                name,
                initials: initials ?? name.slice(0, 2).toUpperCase(),
                color: "#6366f1",
                type: type ?? "work",
                maxUnits: maxUnits ?? 1,
                standardRate: standardRate ?? 0,
                costPerUse: 0,
                calendarId: null,
                email: email ?? null,
                active: true,
                notes: null,
              },
            ],
          },
        });
        return ok({ name });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "update_resource",
    {
      description:
        "Atualiza um recurso (nome, iniciais, tipo, unidades máximas, taxa, e-mail, ativo). Só os campos informados mudam.",
      inputSchema: {
        projectId: z.string().optional(),
        resourceId: z.string(),
        patch: z.record(z.string(), z.unknown()),
      },
    },
    async ({ projectId: requested, resourceId, patch }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const row = ctx.db.select().from(t.resources).where(eq(t.resources.id, resourceId)).get();
        if (!row || row.projectId !== access.projectId) return fail("not_found", "Recurso não encontrado");
        const allowed = new Set([
          "name",
          "initials",
          "color",
          "type",
          "maxUnits",
          "standardRate",
          "costPerUse",
          "calendarId",
          "email",
          "active",
          "notes",
          "teamId",
        ]);
        const merged: t.Resource = { ...row };
        for (const [key, value] of Object.entries(patch)) {
          if (!allowed.has(key)) return fail("invalid_args", `Campo não permitido: ${key}`);
          (merged as unknown as Record<string, unknown>)[key] = value;
        }
        applySync(ctx.db, access.projectId, { upserts: { resources: [merged] } });
        return ok({ resource: merged });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "delete_resource",
    {
      description: "Exclui um recurso e suas atribuições no projeto.",
      inputSchema: { projectId: z.string().optional(), resourceId: z.string() },
    },
    async ({ projectId: requested, resourceId }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const assignments = ctx.db
          .select()
          .from(t.assignments)
          .where(eq(t.assignments.projectId, access.projectId))
          .all()
          .filter((entry) => entry.resourceId === resourceId);
        applySync(ctx.db, access.projectId, {
          deletes: {
            resources: [resourceId],
            assignments: assignments.map((entry) => entry.id),
          },
        } as SyncBatch);
        return ok({ removed: resourceId });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  /* ------------------------------------------------------ atribuições -- */

  server.registerTool(
    "assign_resource",
    {
      description: "Atribui um recurso a uma tarefa com as unidades (padrão 1 = 100%).",
      inputSchema: {
        projectId: z.string().optional(),
        taskId: z.string(),
        resourceId: z.string(),
        units: z.number().optional(),
      },
    },
    async ({ projectId: requested, taskId, resourceId, units }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        applySync(ctx.db, access.projectId, {
          upserts: {
            assignments: [
              {
                id: newId(),
                projectId: access.projectId,
                taskId,
                resourceId,
                units: units ?? 1,
              },
            ],
          },
        });
        return ok({ taskId, resourceId, units: units ?? 1 });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "unassign_resource",
    {
      description: "Remove a atribuição entre recurso e tarefa.",
      inputSchema: {
        projectId: z.string().optional(),
        taskId: z.string(),
        resourceId: z.string(),
      },
    },
    async ({ projectId: requested, taskId, resourceId }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const entry = ctx.db
        .select()
        .from(t.assignments)
        .where(eq(t.assignments.projectId, access.projectId))
        .all()
        .find((row) => row.taskId === taskId && row.resourceId === resourceId);
      if (!entry) return fail("not_found", "Atribuição não encontrada");
      applySync(ctx.db, access.projectId, { deletes: { assignments: [entry.id] } } as SyncBatch);
      return ok({ removed: entry.id });
    },
  );

  /* ------------------------------------------------------ projeto ------ */

  server.registerTool(
    "update_project",
    {
      description:
        "Atualiza metadados do projeto: nome, código, cor, datas, data de status, orçamento e observações.",
      inputSchema: {
        projectId: z.string().optional(),
        patch: z.record(z.string(), z.unknown()),
      },
    },
    async ({ projectId: requested, patch }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const allowed = new Set([
        "name",
        "code",
        "color",
        "start",
        "finish",
        "statusDate",
        "statusAuto",
        "budget",
        "notes",
      ]);
      for (const key of Object.keys(patch)) {
        if (!allowed.has(key)) return fail("invalid_args", `Campo não permitido: ${key}`);
      }
      const updated = updateProject(ctx.db, access.projectId, patch as UpdateProjectInput);
      if (!updated) return fail("not_found", "Projeto não encontrado");
      return ok({ project: updated.project, summary: updated.summary });
    },
  );

  server.registerTool(
    "set_baseline",
    {
      description: "Grava uma baseline do projeto com as datas atuais de todas as tarefas datadas.",
      inputSchema: { projectId: z.string().optional(), name: z.string().optional() },
    },
    async ({ projectId: requested, name }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        const now = Date.now();
        const baselineId = newId();
        const tasks = ctx.db
          .select()
          .from(t.tasks)
          .where(eq(t.tasks.projectId, access.projectId))
          .all()
          .filter((task) => task.start !== null && task.finish !== null);
        applySync(ctx.db, access.projectId, {
          upserts: {
            baselines: [
              {
                id: baselineId,
                projectId: access.projectId,
                name: name ?? `Baseline ${new Date(now).toISOString().slice(0, 10)}`,
                kind: "baseline",
                savedAt: now,
                scope: "project",
              },
            ],
            baseline_values: tasks.map((task) => ({
              baselineId,
              taskId: task.id,
              start: task.start,
              finish: task.finish,
              duration: task.duration,
              work: task.work,
              cost: task.cost,
            })),
          },
        } as SyncBatch);
        return ok({ baselineId, tasks: tasks.length });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  server.registerTool(
    "set_custom_field_value",
    {
      description: "Define o valor de um campo personalizado para uma tarefa, recurso ou o projeto.",
      inputSchema: {
        projectId: z.string().optional(),
        fieldId: z.string(),
        entityId: z.string(),
        valueText: z.string().optional(),
        valueNum: z.number().optional(),
        valueDate: z.number().optional(),
      },
    },
    async ({ projectId: requested, fieldId, entityId, valueText, valueNum, valueDate }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      try {
        applySync(ctx.db, access.projectId, {
          upserts: {
            custom_field_values: [{ fieldId, entityId, valueText: valueText ?? null, valueNum: valueNum ?? null, valueDate: valueDate ?? null }],
          },
        } as SyncBatch);
        return ok({ fieldId, entityId });
      } catch (error) {
        return errorMessage(error);
      }
    },
  );

  /* ------------------------------------------------------ dono --------- */

  server.registerTool(
    "archive_project",
    {
      description: "Arquiva ou desarquiva o projeto (sem excluir nada).",
      inputSchema: { projectId: z.string().optional(), archived: z.boolean() },
    },
    async ({ projectId: requested, archived }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const updated = updateProject(ctx.db, access.projectId, { archived } as UpdateProjectInput);
      return ok({ project: updated });
    },
  );

  server.registerTool(
    "share_project",
    {
      description:
        "Compartilha o projeto com um usuário por e-mail (editor ou leitor). Somente o dono gerencia o acesso.",
      inputSchema: {
        projectId: z.string().optional(),
        email: z.string().min(3),
        role: z.enum(["editor", "viewer"]),
      },
    },
    async ({ projectId: requested, email, role }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      if (access.role !== "owner") return fail("forbidden", "Apenas o dono gerencia o compartilhamento");
      const target = getUserByEmail(ctx.db, email);
      if (!target) return fail("not_found", "Usuário não encontrado");
      const member = upsertMember(ctx.db, access.projectId, target.id, role);
      return ok({ member: { userId: target.id, role: member.role } });
    },
  );

  server.registerTool(
    "remove_member",
    {
      description: "Remove o acesso de um usuário ao projeto. Somente o dono gerencia o acesso.",
      inputSchema: { projectId: z.string().optional(), userId: z.string() },
    },
    async ({ projectId: requested, userId }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      if (access.role !== "owner") return fail("forbidden", "Apenas o dono gerencia o compartilhamento");
      const removed = removeMember(ctx.db, access.projectId, userId);
      return removed ? ok({ removed: userId }) : fail("not_found", "Membro não encontrado");
    },
  );

  server.registerTool(
    "delete_project",
    {
      description:
        "Exclui o projeto em definitivo (fica uma janela de 10 s para desfazer). Somente o dono.",
      inputSchema: { projectId: z.string().optional() },
    },
    async ({ projectId: requested }) => {
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      if (access.role !== "owner") return fail("forbidden", "Apenas o dono exclui o projeto");
      const removed = deleteProject(ctx.db, access.projectId);
      return removed ? ok({ deleted: access.projectId }) : fail("not_found", "Projeto não encontrado");
    },
  );
}
