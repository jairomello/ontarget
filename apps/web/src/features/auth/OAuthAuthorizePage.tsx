import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ApiError, api } from "../../lib/api";
import styles from "./OAuthAuthorizePage.module.css";

/**
 * Consentimento OAuth do MCP (specs/mcp-oauth): o navegador do agente abre
 * esta página; o usuário vê app, conta, recurso e escopos antes de aprovar.
 * A aprovação emite o código de autorização (PKCE) e devolve ao cliente.
 */

interface Summary {
  client: { id: string; name: string; redirectHost: string };
  account: { email: string; name: string };
  scopes: string[];
  resource: string;
  project: { id: string } | null;
}

const SCOPE_LABELS: Record<string, string> = {
  read: "Ler projetos, tarefas, recursos e relatórios",
  write: "Criar e alterar tarefas, recursos e vínculos",
  admin: "Gerenciar compartilhamento e operações do dono",
};

export function OAuthAuthorizePage() {
  const [params] = useSearchParams();
  const query = Object.fromEntries(params.entries());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.mcpAuthorizeValidate(query);
        if (!cancelled) setSummary(result);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Não foi possível validar a conexão");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const result = approve
        ? await api.mcpAuthorizeApprove(query)
        : await api.mcpAuthorizeDeny(query);
      window.location.assign(result.redirectUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível concluir");
      setBusy(false);
    }
  };

  return (
    <div className={styles.page} data-testid="oauth-authorize">
      <div className={styles.card}>
        <h1 className={styles.title}>Conectar aplicativo</h1>

        {error && (
          <p className={styles.error} data-testid="oauth-error">
            {error}
          </p>
        )}

        {summary && (
          <>
            <p className={styles.intro}>
              <strong data-testid="oauth-client">{summary.client.name}</strong> quer acessar sua
              conta no ontarget.
            </p>

            <dl className={styles.meta}>
              <div>
                <dt>Conta</dt>
                <dd data-testid="oauth-account">
                  {summary.account.name} ({summary.account.email})
                </dd>
              </div>
              <div>
                <dt>Redireciona para</dt>
                <dd>{summary.client.redirectHost}</dd>
              </div>
              <div>
                <dt>Escopo</dt>
                <dd data-testid="oauth-resource">
                  {summary.project
                    ? "Somente este projeto"
                    : "Todos os seus projetos + portfólio"}
                </dd>
              </div>
            </dl>

            <ul className={styles.scopes} data-testid="oauth-scopes">
              {summary.scopes.map((scope) => (
                <li key={scope}>
                  <strong>{scope}</strong> — {SCOPE_LABELS[scope] ?? scope}
                </li>
              ))}
            </ul>

            <p className={styles.note}>
              O acesso nunca é maior que o seu: papéis de leitura/edição continuam valendo e você
              pode revogar esta conexão a qualquer momento.
            </p>

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.deny}
                data-testid="oauth-deny"
                disabled={busy}
                onClick={() => void finish(false)}
              >
                Negar
              </button>
              <button
                type="button"
                className={styles.approve}
                data-testid="oauth-approve"
                disabled={busy}
                onClick={() => void finish(true)}
              >
                Aprovar
              </button>
            </div>
          </>
        )}

        {!summary && !error && <p className={styles.note}>Validando solicitação…</p>}
      </div>
    </div>
  );
}
