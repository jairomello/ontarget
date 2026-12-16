import { eq } from "drizzle-orm";
import { runSchedule, type Calendar, type ScheduleLinkInput, type ScheduleResult } from "@ontarget/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Db } from "../db/index";
import * as t from "../db/schema";
import { getProjectDetail, listProjects } from "./projects";
import { roleOf, listMembers } from "./sharing";
import { scopeAllows } from "./mcpOAuth";

/**
 * Tools do MCP (specs/mcp): superfície de leitura do agente, com as mesmas
 * guardas da API — o papel do usuário (owner/editor/viewer) e os escopos do
 * token limitam o que aparece e o que executa. Conexões travadas em um
 * projeto só operam nele.
 */

export interface McpContext {
  db: Db;
  userId: string;
  isAdmin: boolean;
  /** Escopos concedidos no token OAuth (ex.: "read write"). */
  scope: string;
  /** Projeto travado pela conexão; `null` = MCP geral. */
  lockedProjectId: string | null;
}

type ToolOutput = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export type { ToolOutput };

export function ok(data: Record<string, unknown>): ToolOutput {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export function fail(code: string, message: string): ToolOutput {
  return {
    content: [{ type: "text", text: JSON.stringify({ error: { code, message } }) }],
    isError: true,
  };
}

/** Leitura exige o escopo `read` (ou `admin`, que cobre tudo). */
function requireRead(ctx: McpContext): ToolOutput | null {
  return scopeAllows(ctx.scope, "read")
    ? null
    : fail("insufficient_scope", "A conexão não tem o escopo `read`");
}

/**
 * Resolve o projeto e o papel: a trava da conexão prevalece sobre o
 * argumento; sem papel no projeto, o acesso é negado como na API.
 */
export function resolveProject(
  ctx: McpContext,
  requested: string | undefined,
): { projectId: string; role: string } | ToolOutput {
  if (ctx.lockedProjectId && requested && requested !== ctx.lockedProjectId) {
    return fail("mcp_project_locked", "Esta conexão está restrita a um único projeto");
  }
  const projectId = ctx.lockedProjectId ?? requested ?? "";
  if (projectId === "") return fail("invalid_args", "Informe `projectId`");

  const role = roleOf(ctx.db, projectId, ctx.userId, { isAdmin: ctx.isAdmin });
  if (!role) return fail("not_found", "Projeto não encontrado");
  return { projectId, role };
}

const id = () => z.string().min(1);

/** Registra a superfície de leitura no servidor MCP. */
export function registerReadTools(server: McpServer, ctx: McpContext): void {
  server.registerTool(
    "list_projects",
    {
      description:
        "Lista projetos visíveis ao usuário (próprios e compartilhados), com dono, papel do usuário e resumo. Não recebe projeto: é a porta de entrada do portfólio.",
      inputSchema: {
        archived: z.boolean().optional().describe("Inclui projetos arquivados"),
        scope: z.enum(["all", "mine", "shared"]).optional().describe("Filtra por escopo"),
      },
    },
    async ({ archived, scope }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      if (ctx.lockedProjectId) {
        // conexão por projeto: só o projeto dela
        const access = resolveProject(ctx, ctx.lockedProjectId);
        if ("content" in access) return access;
        const found = listProjects(ctx.db, {
          archived: archived ?? false,
          userId: ctx.userId,
          isAdmin: ctx.isAdmin,
          scope: "all",
        }).filter((row) => row.project_id === access.projectId);
        return ok({ projects: found });
      }
      const projects = listProjects(ctx.db, {
        archived: archived ?? false,
        userId: ctx.userId,
        isAdmin: ctx.isAdmin,
        scope: scope ?? "all",
      });
      return ok({ projects });
    },
  );

  server.registerTool(
    "get_project",
    {
      description:
        "Abre o projeto completo: metadados, tarefas, vínculos, recursos, atribuições, calendários, baselines, campos personalizados e o papel do usuário.",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const detail = getProjectDetail(ctx.db, access.projectId);
      if (!detail) return fail("not_found", "Projeto não encontrado");
      return ok({ ...detail, myRole: access.role });
    },
  );

  server.registerTool(
    "search_tasks",
    {
      description: "Busca tarefas por nome (ou trecho de nome), devolvendo id, WBS e datas.",
      inputSchema: {
        projectId: id().optional(),
        query: z.string().min(1),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ projectId: requested, query, limit }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const rows = ctx.db
        .select()
        .from(t.tasks)
        .where(
          eq(t.tasks.projectId, access.projectId),
        )
        .all()
        .filter((task) => task.name.toLowerCase().includes(query.toLowerCase()))
        .slice(0, limit ?? 20)
        .map((task) => ({
          id: task.id,
          name: task.name,
          wbsCode: task.wbsCode,
          outlineNumber: task.outlineNumber,
          start: task.start,
          finish: task.finish,
          isMilestone: task.isMilestone,
          isSummary: task.isSummary,
        }));
      return ok({ tasks: rows });
    },
  );

  server.registerTool(
    "list_tasks",
    {
      description:
        "Lista as tarefas do projeto com filtros opcionais (nome, prefixo WBS, ids, incluir inativas), em ordem de estrutura.",
      inputSchema: {
        projectId: id().optional(),
        nameContains: z.string().optional(),
        wbsPrefix: z.string().optional(),
        ids: z.array(id()).optional(),
        includeInactive: z.boolean().optional(),
        limit: z.number().int().min(1).max(2000).optional(),
      },
    },
    async ({ projectId: requested, nameContains, wbsPrefix, ids, includeInactive, limit }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;

      let rows = ctx.db
        .select()
        .from(t.tasks)
        .where(eq(t.tasks.projectId, access.projectId))
        .all()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

      if (!includeInactive) rows = rows.filter((task) => !task.isInactive);
      if (nameContains) {
        const needle = nameContains.toLowerCase();
        rows = rows.filter((task) => task.name.toLowerCase().includes(needle));
      }
      if (wbsPrefix) rows = rows.filter((task) => (task.outlineNumber ?? "").startsWith(wbsPrefix));
      if (ids && ids.length > 0) {
        const wanted = new Set(ids);
        rows = rows.filter((task) => wanted.has(task.id));
      }
      if (limit) rows = rows.slice(0, limit);

      return ok({ tasks: rows });
    },
  );

  server.registerTool(
    "get_task",
    {
      description: "Devolve uma tarefa completa pelo id (inclui datas manuais, restrições, custos e notas).",
      inputSchema: { projectId: id().optional(), taskId: id() },
    },
    async ({ projectId: requested, taskId }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const task = ctx.db.select().from(t.tasks).where(eq(t.tasks.id, taskId)).get();
      if (!task || task.projectId !== access.projectId) {
        return fail("not_found", "Tarefa não encontrada");
      }
      return ok({ task });
    },
  );

  server.registerTool(
    "list_task_links",
    {
      description: "Lista os vínculos (dependências) entre tarefas: predecessor, sucessor, tipo e lag.",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const links = ctx.db
        .select()
        .from(t.taskLinks)
        .where(eq(t.taskLinks.projectId, access.projectId))
        .all();
      return ok({ links });
    },
  );

  server.registerTool(
    "list_resources",
    {
      description: "Lista os recursos (pessoas/materiais) do projeto, com unidades, taxas e calendário.",
      inputSchema: { projectId: id().optional(), includeInactive: z.boolean().optional() },
    },
    async ({ projectId: requested, includeInactive }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      let rows = ctx.db
        .select()
        .from(t.resources)
        .where(eq(t.resources.projectId, access.projectId))
        .all();
      if (!includeInactive) rows = rows.filter((row) => row.active);
      return ok({ resources: rows });
    },
  );

  server.registerTool(
    "list_assignments",
    {
      description: "Lista as atribuições recurso↔tarefa (unidades, trabalho, custos), com filtro opcional.",
      inputSchema: {
        projectId: id().optional(),
        taskId: id().optional(),
        resourceId: id().optional(),
      },
    },
    async ({ projectId: requested, taskId, resourceId }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      let rows = ctx.db
        .select()
        .from(t.assignments)
        .where(eq(t.assignments.projectId, access.projectId))
        .all();
      if (taskId) rows = rows.filter((row) => row.taskId === taskId);
      if (resourceId) rows = rows.filter((row) => row.resourceId === resourceId);
      return ok({ assignments: rows });
    },
  );

  server.registerTool(
    "list_calendars",
    {
      description: "Lista os calendários do projeto com máscara semanal, jornada e exceções (feriados/dias extras).",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const calendars = ctx.db
        .select()
        .from(t.calendars)
        .where(eq(t.calendars.projectId, access.projectId))
        .all();
      const exceptions = ctx.db.select().from(t.calendarExceptions).all().filter((entry) =>
        calendars.some((calendar) => calendar.id === entry.calendarId),
      );
      return ok({ calendars, exceptions });
    },
  );

  server.registerTool(
    "list_baselines",
    {
      description: "Lista as baselines/interinos salvos do projeto com a data de gravação.",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const baselines = ctx.db
        .select()
        .from(t.baselines)
        .where(eq(t.baselines.projectId, access.projectId))
        .all();
      return ok({ baselines });
    },
  );

  server.registerTool(
    "list_custom_fields",
    {
      description: "Lista os campos personalizados do projeto (tipo, fórmula, indicadores) e seus valores.",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      const fields = ctx.db
        .select()
        .from(t.customFields)
        .where(eq(t.customFields.projectId, access.projectId))
        .all();
      const values = ctx.db
        .select()
        .from(t.customFieldValues)
        .all()
        .filter((entry) => fields.some((field) => field.id === entry.fieldId));
      return ok({ fields, values });
    },
  );

  server.registerTool(
    "list_members",
    {
      description: "Lista quem tem acesso ao projeto (dono, editores e leitores).",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;
      return ok({ members: listMembers(ctx.db, access.projectId) });
    },
  );

  server.registerTool(
    "calculate_schedule",
    {
      description:
        "Recalcula o cronograma (CPM) do projeto no servidor e devolve datas, floats e o caminho crítico — sem alterar nada salvo.",
      inputSchema: { projectId: id().optional() },
    },
    async ({ projectId: requested }) => {
      const denied = requireRead(ctx);
      if (denied) return denied;
      const access = resolveProject(ctx, requested);
      if ("content" in access) return access;

      const detail = getProjectDetail(ctx.db, access.projectId);
      if (!detail) return fail("not_found", "Projeto não encontrado");

      const { project } = detail;
      const { tasks, taskLinks, calendars, calendarExceptions, assignments } = detail.data;
      const toCoreCalendar = (calendarId: string): Calendar | null => {
        const calendar = calendars.find((entry) => entry.id === calendarId);
        if (!calendar) return null;
        return {
          id: calendar.id,
          name: calendar.name,
          weeklyMask: calendar.weeklyMask,
          workingHoursStart: calendar.workingHoursStart,
          workingHoursEnd: calendar.workingHoursEnd,
          exceptions: calendarExceptions
            .filter((entry) => entry.calendarId === calendarId && entry.date !== null)
            .map((entry) => ({
              date: entry.date as number,
              isWorking: entry.isWorking,
              startTime: entry.startTime,
              endTime: entry.endTime,
              name: entry.name,
            })),
        };
      };

      const defaultCalendar =
        toCoreCalendar(project.calendarId ?? calendars[0]?.id ?? "") ??
        ({
          id: "",
          name: "padrão",
          weeklyMask: 0b00011111,
          workingHoursStart: "09:00",
          workingHoursEnd: "18:00",
          exceptions: [],
        } satisfies Calendar);

      const perTaskCalendars: Record<string, Calendar> = {};
      for (const task of tasks) {
        if (!task.calendarId) continue;
        const calendar = toCoreCalendar(task.calendarId);
        if (calendar) perTaskCalendars[task.calendarId] = calendar;
      }

      const units: Record<string, number> = {};
      for (const assignment of assignments) {
        units[assignment.taskId] = (units[assignment.taskId] ?? 0) + assignment.units;
      }

      const result: ScheduleResult = runSchedule({
        tasks,
        links: taskLinks.map(
          (link) =>
            ({
              ...link,
              type: link.type as ScheduleLinkInput["type"],
            }) satisfies ScheduleLinkInput,
        ),
        calendar: defaultCalendar,
        calendars: perTaskCalendars,
        units,
      });

      return ok({
        tasks: result.tasks,
        criticalPath: result.criticalPath,
      });
    },
  );
}
