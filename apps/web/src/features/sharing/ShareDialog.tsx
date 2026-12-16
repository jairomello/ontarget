import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type ProjectMember } from "../../lib/api";
import styles from "./ShareDialog.module.css";

/**
 * Compartilhamento de projeto (specs/sharing): o dono convida pessoas por
 * e-mail definindo o papel — editor (escreve) ou leitor (só lê).
 */
export function ShareDialog({
  projectId,
  projectName,
  onClose,
}: {
  projectId: string;
  projectName?: string;
  onClose: () => void;
}) {
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const { members: list } = await api.listMembers(projectId);
      setMembers(list);
    } catch {
      setMembers([]);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    setNotice(null);
    try {
      await api.addMember(projectId, email.trim(), role);
      setEmail("");
      setNotice({ kind: "ok", text: "Acesso concedido" });
      await load();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof ApiError ? error.message : "Não foi possível compartilhar",
      });
    }
  };

  const changeRole = async (member: ProjectMember, next: string) => {
    setNotice(null);
    try {
      await api.updateMemberRole(projectId, member.userId, next);
      await load();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof ApiError ? error.message : "Não foi possível alterar o papel",
      });
    }
  };

  const remove = async (member: ProjectMember) => {
    setNotice(null);
    try {
      await api.removeMember(projectId, member.userId);
      await load();
    } catch {
      setNotice({ kind: "error", text: "Não foi possível remover o acesso" });
    }
  };

  return (
    <div className={styles.backdrop} data-testid="share-backdrop" onClick={onClose} role="presentation">
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={`Compartilhar ${projectName}`}
        data-testid="share-dialog"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className={styles.header}>
          <h2 className={styles.title} data-testid="share-title">
            Compartilhar{projectName ? ` — ${projectName}` : ""}
          </h2>
          <button type="button" className={styles.close} data-testid="share-close" onClick={onClose}>
            Fechar
          </button>
        </header>

        <div className={styles.form}>
          <input
            type="email"
            className={styles.input}
            data-testid="share-email"
            placeholder="e-mail do usuário"
            aria-label="E-mail do usuário"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <select
            className={styles.select}
            data-testid="share-role"
            aria-label="Papel do usuário"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            <option value="editor">Pode editar</option>
            <option value="viewer">Somente leitura</option>
          </select>
          <button
            type="button"
            className={styles.primary}
            data-testid="share-submit"
            disabled={email.trim() === ""}
            onClick={() => void add()}
          >
            Compartilhar
          </button>
        </div>

        {notice && (
          <p
            className={notice.kind === "error" ? styles.error : styles.success}
            data-testid="share-notice"
          >
            {notice.text}
          </p>
        )}

        <ul className={styles.list} data-testid="share-members">
          {(members ?? []).map((member) => (
            <li key={member.userId} className={styles.member} data-testid="share-member" data-email={member.email}>
              <span className={styles.avatar} aria-hidden="true">
                {member.name
                  .split(/\s+/)
                  .map((part) => part[0] ?? "")
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <span className={styles.identity}>
                <strong>{member.name}</strong>
                <span>{member.email}</span>
              </span>
              {member.role === "owner" ? (
                <span className={styles.ownerBadge} data-testid="share-role-label">
                  Dono
                </span>
              ) : (
                <>
                  <select
                    className={styles.select}
                    data-testid="share-member-role"
                    value={member.role}
                    onChange={(event) => void changeRole(member, event.target.value)}
                  >
                    <option value="editor">Pode editar</option>
                    <option value="viewer">Somente leitura</option>
                  </select>
                  <button
                    type="button"
                    className={styles.remove}
                    data-testid="share-member-remove"
                    onClick={() => void remove(member)}
                  >
                    Remover
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
