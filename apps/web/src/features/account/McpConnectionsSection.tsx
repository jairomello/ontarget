import { useCallback, useEffect, useState } from "react";
import { api, formatDate, type ApiError } from "../../lib/api";
import { McpConnectDialog } from "../mcp/McpConnectDialog";
import styles from "./account.module.css";

/**
 * Conexões MCP da conta (specs/mcp-oauth): guia da conexão ampla (portfólio
 * e todos os projetos) e a lista de conexões OAuth ativas com revogação.
 */
export function McpConnectionsSection() {
  const [guideOpen, setGuideOpen] = useState(false);
  const [grants, setGrants] = useState<
    Array<{
      id: string;
      clientName: string;
      scope: string;
      resource: string;
      projectId: string | null;
      createdAt: number;
      lastUsedAt: number | null;
    }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { grants: list } = await api.mcpListGrants();
      setGrants(list);
    } catch {
      setGrants([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (id: string) => {
    setNotice(null);
    try {
      await api.mcpRevokeGrant(id);
      setNotice("Conexão revogada");
      await load();
    } catch (error) {
      setNotice((error as ApiError).message ?? "Não foi possível revogar");
    }
  };

  return (
    <section className={styles.section} aria-labelledby="conta-mcp" data-testid="mcp-connections">
      <h2 id="conta-mcp">Conexões MCP</h2>
      <p className={styles.sectionHint}>
        Conecte agentes (Claude Code, OpenCode, Codex…) por OAuth. A conexão abaixo é ampla —
        portfólio e todos os seus projetos; dentro de um projeto, use o menu{" "}
        <strong>Integrações</strong> para uma conexão restrita a ele.
      </p>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.buttonPrimary}
          data-testid="mcp-connect-open"
          onClick={() => setGuideOpen(true)}
        >
          Conectar agente
        </button>
      </div>

      <h3 className={styles.subheading}>Conexões ativas</h3>
      {grants.length === 0 ? (
        <p className={styles.empty} data-testid="mcp-grants-empty">
          Nenhuma conexão ativa.
        </p>
      ) : (
        <ul className={styles.keyList} data-testid="mcp-grants">
          {grants.map((grant) => (
            <li key={grant.id} className={styles.keyItem} data-testid="mcp-grant-row">
              <span className={styles.keyInfo}>
                <strong className={styles.keyName}>{grant.clientName}</strong>
                <span className={styles.keyMeta}>
                  {grant.projectId ? "Somente um projeto" : "Todos os projetos"} · escopo{" "}
                  {grant.scope}
                </span>
              </span>
              <span className={styles.keyMeta} data-testid="mcp-grant-last-used">
                {grant.lastUsedAt ? `último uso ${formatDate(grant.lastUsedAt)}` : "nunca usada"}
              </span>
              <button
                type="button"
                className={styles.buttonDanger}
                data-testid="mcp-grant-revoke"
                onClick={() => void revoke(grant.id)}
              >
                Revogar
              </button>
            </li>
          ))}
        </ul>
      )}

      {notice && (
        <p className={styles.messageOk} data-testid="mcp-notice" role="status">
          {notice}
        </p>
      )}

      {guideOpen && <McpConnectDialog onClose={() => setGuideOpen(false)} />}
    </section>
  );
}
