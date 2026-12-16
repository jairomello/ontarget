import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError, api, formatDate, type AdminUser } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import styles from "./AdminPage.module.css";

/**
 * Administração da plataforma (specs/admin): console com seções para usuários,
 * papéis, tenants, autenticação, IA, MCP, integrações e observabilidade.
 * A superfície inteira é restrita a administradores — a guarda de verdade é
 * no servidor (`/api/admin` responde 403 para member).
 */

const SECTIONS: Array<{ id: string; label: string; hint: string }> = [
  { id: "visao-geral", label: "Visão geral", hint: "Saúde e métricas básicas da plataforma" },
  { id: "usuarios", label: "Usuários", hint: "Convites, papéis e reset de senha" },
  { id: "permissoes", label: "Permissões", hint: "Políticas por papel e por tenant" },
  { id: "tenants", label: "Tenants", hint: "Criação e gestão de organizações" },
  { id: "autenticacao", label: "Autenticação", hint: "SSO, MFA, política de senha e sessões" },
  { id: "ia", label: "IA", hint: "Modelos, chaves e limites de uso" },
  { id: "mcp", label: "MCP", hint: "Servidores e credenciais MCP da plataforma" },
  { id: "integracoes", label: "Integrações", hint: "Webhooks e APIs externas" },
  { id: "observabilidade", label: "Observabilidade", hint: "Logs, auditoria e erros" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  member: "Membro",
};

/** Linha editável da tabela de usuários (specs/admin — "Gestão de usuários"). */
function UserRow({
  entry,
  isSelf,
  onSave,
  onReset,
  onRoleChange,
  onAvatar,
}: {
  entry: AdminUser;
  isSelf: boolean;
  onSave: (patch: { name: string; email: string; active: boolean }) => Promise<void>;
  onReset: () => Promise<void>;
  onRoleChange: (role: string) => Promise<void>;
  onAvatar: (file: Blob) => Promise<void>;
}) {
  const [name, setName] = useState(entry.name);
  const [email, setEmail] = useState(entry.email);
  const [active, setActive] = useState(entry.active);
  const dirty = name !== entry.name || email !== entry.email || active !== entry.active;

  return (
    <tr data-testid="admin-user-row" data-email={entry.email}>
      <td>
        <div className={styles.userCell}>
          <label className={styles.avatarButton} title="Trocar foto">
            {entry.hasAvatar ? (
              <img
                className={styles.userAvatar}
                src={`/api/admin/users/${entry.id}/avatar`}
                alt=""
              />
            ) : (
              <span className={styles.userInitials} aria-hidden="true">
                {entry.name
                  .split(/\s+/)
                  .map((part) => part[0] ?? "")
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
            )}
            <input
              data-testid="admin-user-avatar"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onAvatar(file);
                event.target.value = "";
              }}
            />
          </label>
          <input
            data-testid="admin-user-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </td>
      <td>
        <input
          data-testid="admin-user-email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </td>
      <td data-testid="admin-user-last-login">
        {entry.lastLoginAt ? formatDate(entry.lastLoginAt) : "nunca"}
      </td>
      <td>
        <select
          data-testid="admin-user-role"
          value={entry.role}
          disabled={isSelf}
          onChange={(event) => void onRoleChange(event.target.value)}
        >
          <option value="admin">{ROLE_LABELS.admin}</option>
          <option value="member">{ROLE_LABELS.member}</option>
        </select>
      </td>
      <td>
        <label className={styles.activeToggle}>
          <input
            data-testid="admin-user-active"
            type="checkbox"
            checked={active}
            disabled={isSelf}
            onChange={(event) => setActive(event.target.checked)}
          />
          ativo
        </label>
      </td>
      <td>
        <div className={styles.rowActions}>
          <button
            type="button"
            className={styles.primary}
            data-testid="admin-user-save"
            disabled={!dirty}
            onClick={() => void onSave({ name, email, active })}
          >
            Salvar
          </button>
          <button
            type="button"
            className={styles.secondary}
            data-testid="admin-user-reset"
            onClick={() => void onReset()}
          >
            Resetar senha
          </button>
        </div>
      </td>
    </tr>
  );
}

export function AdminPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { section } = useParams<{ section?: string }>();
  const active = section && SECTIONS.some((entry) => entry.id === section) ? section : "visao-geral";

  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [generated, setGenerated] = useState<{ email: string; password: string } | null>(null);

  const isAdmin = user?.role === "admin";

  const loadUsers = useCallback(async () => {
    try {
      const { users: list } = await api.adminListUsers();
      setUsers(list);
    } catch {
      setUsers([]);
    }
  }, []);

  useEffect(() => {
    if (isAdmin && active === "usuarios") void loadUsers();
  }, [isAdmin, active, loadUsers]);

  if (!user) return null;

  if (!isAdmin) {
    return (
      <div className={styles.denied} data-testid="admin-denied">
        <h1>Acesso restrito</h1>
        <p>A administração da plataforma é exclusiva de administradores.</p>
      </div>
    );
  }

  const invite = async () => {
    setNotice(null);
    setGenerated(null);
    try {
      const result = await api.adminInviteUser({
        email: inviteEmail,
        name: inviteName || undefined,
        role: inviteRole,
      });
      setGenerated({ email: result.user.email, password: result.password });
      setInviteEmail("");
      setInviteName("");
      setInviteRole("member");
      await loadUsers();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof ApiError ? error.message : "Não foi possível convidar",
      });
    }
  };

  const resetPassword = async (target: AdminUser) => {
    setNotice(null);
    setGenerated(null);
    try {
      const result = await api.adminResetPassword(target.id);
      setGenerated({ email: target.email, password: result.password });
    } catch {
      setNotice({ kind: "error", text: "Não foi possível redefinir a senha" });
    }
  };

  const changeRole = async (target: AdminUser, role: string) => {
    setNotice(null);
    try {
      await api.adminUpdateRole(target.id, role);
      await loadUsers();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof ApiError ? error.message : "Não foi possível alterar o papel",
      });
    }
  };

  const saveUser = async (
    target: AdminUser,
    patch: { name: string; email: string; active: boolean },
  ) => {
    setNotice(null);
    try {
      await api.adminUpdateUser(target.id, patch);
      await loadUsers();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof ApiError ? error.message : "Não foi possível salvar",
      });
    }
  };

  const uploadAvatar = async (target: AdminUser, file: Blob) => {
    setNotice(null);
    try {
      await api.adminUploadAvatar(target.id, file);
      await loadUsers();
    } catch {
      setNotice({ kind: "error", text: "Não foi possível enviar a foto" });
    }
  };

  return (
    <div className={styles.page} data-testid="admin-page">
      <nav className={styles.sidebar} aria-label="Seções de administração">
        <h1 className={styles.sidebarTitle}>Administração</h1>
        {SECTIONS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            data-testid={`admin-nav-${entry.id}`}
            className={active === entry.id ? styles.navItemActive : styles.navItem}
            aria-current={active === entry.id ? "page" : undefined}
            onClick={() => navigate(`/admin/${entry.id}`)}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      <section className={styles.content} aria-label={SECTIONS.find((e) => e.id === active)?.label}>
        <header className={styles.contentHeader}>
          <h2 className={styles.contentTitle}>
            {SECTIONS.find((entry) => entry.id === active)?.label}
          </h2>
          <p className={styles.contentHint}>
            {SECTIONS.find((entry) => entry.id === active)?.hint}
          </p>
        </header>

        {active === "usuarios" ? (
          <>
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Convidar usuário</h3>
              <div className={styles.form}>
                <label className={styles.field}>
                  <span>E-mail</span>
                  <input
                    data-testid="admin-invite-email"
                    type="email"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                </label>
                <label className={styles.field}>
                  <span>Nome</span>
                  <input
                    data-testid="admin-invite-name"
                    value={inviteName}
                    onChange={(event) => setInviteName(event.target.value)}
                  />
                </label>
                <label className={styles.field}>
                  <span>Papel</span>
                  <select
                    data-testid="admin-invite-role"
                    value={inviteRole}
                    onChange={(event) => setInviteRole(event.target.value)}
                  >
                    <option value="member">Membro</option>
                    <option value="admin">Administrador</option>
                  </select>
                </label>
                <button
                  type="button"
                  className={styles.primary}
                  data-testid="admin-invite-submit"
                  disabled={inviteEmail.trim() === ""}
                  onClick={() => void invite()}
                >
                  Convidar
                </button>
              </div>
              {generated && (
                <p className={styles.secret} data-testid="admin-generated-password">
                  Senha de <strong>{generated.email}</strong>: <code>{generated.password}</code> —
                  exibida uma única vez.
                </p>
              )}
              {notice && (
                <p
                  className={notice.kind === "error" ? styles.error : styles.success}
                  data-testid="admin-notice"
                >
                  {notice.text}
                </p>
              )}
            </div>

            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Usuários</h3>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>E-mail</th>
                    <th>Último acesso</th>
                    <th>Papel</th>
                    <th>Situação</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody data-testid="admin-users">
                  {(users ?? []).map((entry) => (
                    <UserRow
                      key={entry.id}
                      entry={entry}
                      isSelf={entry.id === user.id}
                      onSave={(patch) => saveUser(entry, patch)}
                      onReset={() => resetPassword(entry)}
                      onRoleChange={(role) => changeRole(entry, role)}
                      onAvatar={(file) => uploadAvatar(entry, file)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className={styles.card}>
            <p className={styles.placeholder} data-testid="admin-placeholder">
              Seção em construção — o escopo será configurado aqui.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
