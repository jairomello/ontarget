import { and, eq } from "drizzle-orm";
import { newId } from "@ontarget/shared";
import type { Db } from "../db/index";
import * as t from "../db/schema";

/**
 * Compartilhamento de projetos (specs/sharing).
 *
 * Papéis efetivos de um usuário sobre um projeto:
 *  - `owner`: dono (`projects.owner_id`) — edita e gerencia o compartilhamento;
 *  - `editor`: membro com escrita;
 *  - `viewer`: membro somente leitura.
 *
 * Administradores da plataforma têm acesso `owner` a todos os projetos
 * (specs/admin — o admin gerencia a plataforma inteira).
 */

export type ProjectRole = "owner" | "editor" | "viewer";
export type MemberRole = "editor" | "viewer";

export const MEMBER_ROLES: readonly MemberRole[] = ["editor", "viewer"];

export function isMemberRole(value: unknown): value is MemberRole {
  return typeof value === "string" && (MEMBER_ROLES as readonly string[]).includes(value);
}

export interface ProjectMemberInfo {
  userId: string;
  name: string;
  email: string;
  hasAvatar: boolean;
  role: ProjectRole;
  createdAt: number;
}

/** Papel de membro (sem contar o dono); `null` quando não é membro. */
export function memberRoleOf(db: Db, projectId: string, userId: string): MemberRole | null {
  const row = db
    .select()
    .from(t.projectMembers)
    .where(
      and(eq(t.projectMembers.projectId, projectId), eq(t.projectMembers.userId, userId)),
    )
    .get();
  return row?.role ?? null;
}

/** Papel efetivo do usuário sobre o projeto; `null` = sem acesso. */
export function roleOf(
  db: Db,
  projectId: string,
  userId: string,
  options: { isAdmin?: boolean } = {},
): ProjectRole | null {
  const project = db.select().from(t.projects).where(eq(t.projects.id, projectId)).get();
  if (!project) return null;
  if (project.ownerId === userId) return "owner";
  const member = memberRoleOf(db, projectId, userId);
  if (member) return member;
  if (options.isAdmin) return "owner";
  return null;
}

/** Só dono e editor escrevem (specs/sharing — "Papel de leitura"). */
export function canWrite(role: ProjectRole | null): boolean {
  return role === "owner" || role === "editor";
}

/** Membros do projeto (inclui o dono, com papel `owner`). */
export function listMembers(db: Db, projectId: string): ProjectMemberInfo[] {
  const project = db.select().from(t.projects).where(eq(t.projects.id, projectId)).get();
  const rows = db
    .select({
      userId: t.users.id,
      name: t.users.name,
      email: t.users.email,
      hasAvatar: t.users.avatarPath,
      role: t.projectMembers.role,
      createdAt: t.projectMembers.createdAt,
    })
    .from(t.projectMembers)
    .innerJoin(t.users, eq(t.users.id, t.projectMembers.userId))
    .where(eq(t.projectMembers.projectId, projectId))
    .all();

  const members: ProjectMemberInfo[] = rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    email: row.email,
    hasAvatar: row.hasAvatar !== null,
    role: row.role,
    createdAt: row.createdAt,
  }));

  if (project?.ownerId) {
    const owner = db.select().from(t.users).where(eq(t.users.id, project.ownerId)).get();
    if (owner) {
      members.unshift({
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        hasAvatar: owner.avatarPath !== null,
        role: "owner",
        createdAt: project.createdAt ?? 0,
      });
    }
  }

  return members;
}

/** Adiciona (ou atualiza) o papel do membro. */
export function upsertMember(
  db: Db,
  projectId: string,
  userId: string,
  role: MemberRole,
): typeof t.projectMembers.$inferSelect {
  const now = Date.now();
  const existing = db
    .select()
    .from(t.projectMembers)
    .where(
      and(eq(t.projectMembers.projectId, projectId), eq(t.projectMembers.userId, userId)),
    )
    .get();

  if (existing) {
    return db
      .update(t.projectMembers)
      .set({ role, updatedAt: now })
      .where(eq(t.projectMembers.id, existing.id))
      .returning()
      .get()!;
  }

  return db
    .insert(t.projectMembers)
    .values({ id: newId(), projectId, userId, role, createdAt: now, updatedAt: now })
    .returning()
    .get();
}

/** Remove o membro (o dono não pode ser removido aqui). */
export function removeMember(db: Db, projectId: string, userId: string): boolean {
  const existing = memberRoleOf(db, projectId, userId);
  if (!existing) return false;
  db.delete(t.projectMembers)
    .where(
      and(eq(t.projectMembers.projectId, projectId), eq(t.projectMembers.userId, userId)),
    )
    .run();
  return true;
}
