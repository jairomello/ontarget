/**
 * Cliente HTTP da API do ontarget.
 * Erros viram `ApiError` com o código vindo do servidor.
 */
import type {
  Assignment,
  Baseline,
  BaselineValue,
  Calendar,
  CalendarException,
  CommentSummary,
  CustomField,
  CustomFieldValue,
  LibraryItem,
  Resource,
  Task,
  TaskComment,
  TaskLink,
  Team,
} from "../store/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Corpo adicional retornado pelo servidor (ex.: snapshots disponíveis). */
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ProjectSummary {
  project_id: string;
  name: string;
  code: string | null;
  color: string | null;
  start: number | null;
  finish: number | null;
  archived: number;
  updated_at: number;
  task_count: number;
  resource_count: number;
  percent_complete: number;
  min_start: number | null;
  max_finish: number | null;
  /** Compartilhamento (specs/sharing): dono e papel do usuário logado. */
  owner_id: string | null;
  owner_name: string | null;
  member_role: string | null;
}

/** Membro de um projeto compartilhado (specs/sharing). */
export interface ProjectMember {
  userId: string;
  name: string;
  email: string;
  hasAvatar: boolean;
  role: string;
  createdAt: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  code: string | null;
  color: string;
  start: number | null;
  finish: number | null;
  statusDate: number | null;
  statusAuto: boolean;
  calendarId: string | null;
  defaultTaskType: string;
  defaultSchedulingMode: string;
  percentComplete: number;
  budget: number | null;
  notes: string | null;
  archived: boolean;
  templateKey: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectAggregate {
  project: ProjectRecord;
  summary: ProjectSummary | undefined;
}

export interface ProjectDetail extends ProjectAggregate {
  data: {
    tasks: Task[];
    taskLinks: TaskLink[];
    resources: Resource[];
    assignments: Assignment[];
    calendars: Calendar[];
    calendarExceptions: CalendarException[];
    teams: Team[];
    baselines: Baseline[];
    baselineValues: BaselineValue[];
    customFields: CustomField[];
    customFieldValues: CustomFieldValue[];
    libraryItems: LibraryItem[];
  };
}

/**
 * Notificação de sessão expirada (specs/user-auth — "Sessão expirada").
 * O `AuthProvider` registra o handler que limpa o estado e volta ao login
 * preservando a rota pretendida.
 */
let unauthorizedHandler: (() => void) | undefined;

export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  unauthorizedHandler = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    let code = "unknown_error";
    let message = `Falha na requisição (${response.status})`;
    let details: unknown;
    try {
      const body = (await response.json()) as {
        error?: { code?: string; message?: string; snapshots?: unknown };
      };
      details = body;
      if (body.error) {
        code = body.error.code ?? code;
        message = body.error.message ?? message;
      }
    } catch {
      // corpo não JSON: mantém a mensagem genérica
    }
    // 401 em qualquer chamada de dados derruba a sessão no cliente.
    if (response.status === 401) unauthorizedHandler?.();
    throw new ApiError(response.status, code, message, details);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

/** Conta devolvida pelas rotas de autenticação e de perfil. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  hasAvatar: boolean;
  role: string;
  theme: string;
  density: string;
  palette: string;
}

/** Usuário listado na administração da plataforma (specs/admin). */
export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
  hasAvatar: boolean;
  lastLoginAt: number | null;
  createdAt: number;
}

/** Chave de API listada: nunca vem com valor nem hash. */
export interface ApiKeyInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export const api = {
  me: () => request<{ user: AuthUser }>("/api/auth/me"),

  login: (input: { email: string; password: string }) =>
    request<{ user: AuthUser }>("/api/auth/login", jsonInit("POST", input)),

  logout: () => request<{ ok: boolean }>("/api/auth/logout", jsonInit("POST", {})),

  updateProfile: (patch: { name?: string; theme?: string; density?: string; palette?: string }) =>
    request<{ user: AuthUser }>("/api/users/me", jsonInit("PATCH", patch)),

  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => request<{ ok: boolean }>("/api/users/me/password", jsonInit("PATCH", input)),

  uploadAvatar: (file: Blob) => {
    const form = new FormData();
    form.append("avatar", file, "avatar.webp");
    return request<{ user: AuthUser }>("/api/users/me/avatar", { method: "PUT", body: form });
  },

  removeAvatar: () => request<{ user: AuthUser }>("/api/users/me/avatar", { method: "DELETE" }),

  listApiKeys: () => request<{ keys: ApiKeyInfo[] }>("/api/api-keys"),

  createApiKey: (name: string) =>
    request<{ key: ApiKeyInfo; value: string }>("/api/api-keys", jsonInit("POST", { name })),

  revokeApiKey: (id: string) =>
    request<{ key: ApiKeyInfo }>(`/api/api-keys/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* --- administração da plataforma (specs/admin) -------------------------- */

  adminListUsers: () => request<{ users: AdminUser[] }>("/api/admin/users"),

  adminInviteUser: (input: { email: string; name?: string; role?: string }) =>
    request<{ user: AdminUser; password: string }>("/api/admin/users", jsonInit("POST", input)),

  adminResetPassword: (id: string) =>
    request<{ password: string }>(
      `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
      jsonInit("POST", {}),
    ),

  adminUpdateRole: (id: string, role: string) =>
    request<{ user: AdminUser }>(
      `/api/admin/users/${encodeURIComponent(id)}/role`,
      jsonInit("PATCH", { role }),
    ),

  adminUpdateUser: (id: string, patch: { name?: string; email?: string; active?: boolean }) =>
    request<{ user: AdminUser }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      jsonInit("PATCH", patch),
    ),

  adminUploadAvatar: (id: string, file: Blob) => {
    const form = new FormData();
    form.append("avatar", file, "avatar.webp");
    return request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}/avatar`, {
      method: "PUT",
      body: form,
    });
  },

  /* --- compartilhamento de projetos (specs/sharing) ----------------------- */

  listMembers: (projectId: string) =>
    request<{ members: ProjectMember[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/members`,
    ),

  addMember: (projectId: string, email: string, role: string) =>
    request<{ member: { userId: string; role: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}/members`,
      jsonInit("POST", { email, role }),
    ),

  updateMemberRole: (projectId: string, userId: string, role: string) =>
    request<{ member: { userId: string; role: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      jsonInit("PATCH", { role }),
    ),

  removeMember: (projectId: string, userId: string) =>
    request<void>(
      `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    ),

  /* --- OAuth do MCP (specs/mcp-oauth) ------------------------------------ */

  mcpAuthorizeValidate: (params: Record<string, string>) =>
    request<{
      client: { id: string; name: string; redirectHost: string };
      account: { email: string; name: string };
      scopes: string[];
      resource: string;
      project: { id: string } | null;
    }>(`/api/oauth/mcp/authorize/validate?${new URLSearchParams(params)}`),

  mcpAuthorizeApprove: (params: Record<string, string>) =>
    request<{ redirectUrl: string }>(
      "/api/oauth/mcp/authorize/approve",
      jsonInit("POST", params),
    ),

  mcpAuthorizeDeny: (params: Record<string, string>) =>
    request<{ redirectUrl: string }>("/api/oauth/mcp/authorize/deny", jsonInit("POST", params)),

  mcpListGrants: () =>
    request<{
      grants: Array<{
        id: string;
        clientName: string;
        scope: string;
        resource: string;
        projectId: string | null;
        createdAt: number;
        lastUsedAt: number | null;
      }>;
    }>("/api/oauth/mcp/grants"),

  mcpRevokeGrant: (id: string) =>
    request<void>(`/api/oauth/mcp/grants/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listProjects: (archived = false, scope: "all" | "mine" | "shared" = "all") =>
    request<{ projects: ProjectSummary[] }>(
      `/api/projects?archived=${archived ? "true" : "false"}&scope=${scope}`,
    ),

  getProject: (id: string) =>
    request<ProjectDetail>(`/api/projects/${encodeURIComponent(id)}`),

  createProject: (input: { name: string; templateKey?: string; start?: number }) =>
    request<ProjectAggregate>("/api/projects", jsonInit("POST", input)),

  updateProject: (id: string, patch: Record<string, unknown>) =>
    request<ProjectAggregate>(`/api/projects/${encodeURIComponent(id)}`, jsonInit("PATCH", patch)),

  archiveProject: (id: string, archived: boolean) =>
    request<ProjectAggregate>(`/api/projects/${encodeURIComponent(id)}/archive`, {
      ...jsonInit("POST", { archived }),
    }),

  duplicateProject: (id: string) =>
    request<ProjectAggregate>(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
      method: "POST",
    }),

  deleteProject: (id: string) =>
    request<void>(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),

  restoreProject: (id: string) =>
    request<ProjectAggregate>(`/api/projects/${encodeURIComponent(id)}/restore`, {
      method: "POST",
    }),

  /** Recupera o projeto a partir de um snapshot (dados corrompidos). */
  recoverProject: (id: string, snapshotId: string) =>
    request<ProjectDetail>(`/api/projects/${encodeURIComponent(id)}/recover`, {
      ...jsonInit("POST", { snapshotId }),
    }),

  /** Envio em lote das alterações do domínio (idempotente). */
  sync: (id: string, batch: SyncBatch) =>
    request<{ upserted: Record<string, number>; deleted: Record<string, number> }>(
      `/api/projects/${encodeURIComponent(id)}/sync`,
      jsonInit("POST", batch),
    ),

  /** Importação transacional (substitui ou mescla em uma única transação). */
  importProject: (
    id: string,
    payload: { mode: "replace" | "merge"; replaceEntities: string[]; upserts: Record<string, unknown[]> },
  ) =>
    request<{ upserted: Record<string, number>; deleted: Record<string, number> }>(
      `/api/projects/${encodeURIComponent(id)}/import`,
      jsonInit("POST", payload),
    ),

  /* --- comentários em tarefas (specs/task-comments) --------------------- */

  listComments: (projectId: string, taskId: string, page = 1, limit = 20) =>
    request<{ data: TaskComment[]; total: number; page: number; limit: number; summary: CommentSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments?page=${page}&limit=${limit}`,
    ),

  listCommentReplies: (projectId: string, taskId: string, commentId: string) =>
    request<{ data: TaskComment[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}/replies`,
    ),

  createComment: (projectId: string, taskId: string, input: { body: string; parentId?: string | null }) =>
    request<{ comment: TaskComment }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments`,
      jsonInit("POST", input),
    ),

  updateComment: (projectId: string, taskId: string, commentId: string, body: string) =>
    request<{ comment: TaskComment }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
      jsonInit("PATCH", { body }),
    ),

  deleteComment: (projectId: string, taskId: string, commentId: string) =>
    request<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" },
    ),

  likeComment: (projectId: string, taskId: string, commentId: string) =>
    request<{ commentId: string; likesCount: number; likedByMe: boolean; likes: string[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}/like`,
      { method: "PUT" },
    ),

  unlikeComment: (projectId: string, taskId: string, commentId: string) =>
    request<{ commentId: string; likesCount: number; likedByMe: boolean; likes: string[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}/like`,
      { method: "DELETE" },
    ),
};

export interface SyncBatch {
  upserts?: Record<string, unknown[]>;
  /** Ids simples ou tuplas da chave primária composta. */
  deletes?: Record<string, Array<string | [string, string]>>;
}

/** Datas em pt-BR sempre em UTC-naive (docs/architecture.md §8.1). */
const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return dateFormatter.format(new Date(value));
}

export function formatDateTime(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return dateTimeFormatter.format(new Date(value));
}
