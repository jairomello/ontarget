import { useState } from "react";
import styles from "./McpConnectDialog.module.css";

/**
 * Guia de conexão MCP (specs/mcp): mostra a URL do recurso (geral ou do
 * projeto) e as instruções prontas para os principais agentes. A conexão é
 * por OAuth — o cliente registra sozinho na primeira utilização.
 */

interface Snippet {
  id: string;
  label: string;
  body: (url: string) => string;
}

const SNIPPETS: Snippet[] = [
  {
    id: "generic",
    label: "Config genérica (mcp.json)",
    body: (url) =>
      JSON.stringify({ mcpServers: { ontarget: { type: "http", url } } }, null, 2),
  },
  {
    id: "claude",
    label: "Claude Code",
    body: (url) => `claude mcp add --transport http ontarget ${url}`,
  },
  {
    id: "opencode",
    label: "OpenCode",
    body: (url) =>
      JSON.stringify(
        { mcp: { ontarget: { type: "remote", url, enabled: true } } },
        null,
        2,
      ),
  },
  {
    id: "codex",
    label: "Codex (~/.codex/config.toml)",
    body: (url) => `[mcp_servers.ontarget]\nurl = "${url}"`,
  },
];

export function McpConnectDialog({
  projectId,
  projectName,
  onClose,
}: {
  projectId?: string;
  projectName?: string;
  onClose: () => void;
}) {
  const url = projectId
    ? `${window.location.origin}/mcp/projects/${projectId}`
    : `${window.location.origin}/mcp`;
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className={styles.backdrop} data-testid="mcp-dialog-backdrop" onClick={onClose} role="presentation">
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label="Conectar agente (MCP)"
        data-testid="mcp-dialog"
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
          <h2 className={styles.title} data-testid="mcp-dialog-title">
            Conectar agente{projectName ? ` — ${projectName}` : ""}
          </h2>
          <button type="button" className={styles.close} data-testid="mcp-dialog-close" onClick={onClose}>
            Fechar
          </button>
        </header>

        <p className={styles.hint} data-testid="mcp-dialog-scope">
          {projectId
            ? "Esta conexão fica restrita a este projeto: as tools operam só nele."
            : "Conexão ampla: portfólio e todos os seus projetos, com os mesmos papéis da interface."}
        </p>

        <div className={styles.urlRow}>
          <input
            className={styles.url}
            data-testid="mcp-url"
            readOnly
            value={url}
            aria-label="URL do MCP"
            onFocus={(event) => event.target.select()}
          />
          <button
            type="button"
            className={styles.primary}
            data-testid="mcp-copy-url"
            onClick={() => void copy("url", url)}
          >
            {copied === "url" ? "Copiado!" : "Copiar URL"}
          </button>
        </div>

        {SNIPPETS.map((snippet) => (
          <section key={snippet.id} className={styles.snippet}>
            <div className={styles.snippetHeader}>
              <h3 className={styles.snippetLabel}>{snippet.label}</h3>
              <button
                type="button"
                className={styles.secondary}
                data-testid={`mcp-copy-${snippet.id}`}
                onClick={() => void copy(snippet.id, snippet.body(url))}
              >
                {copied === snippet.id ? "Copiado!" : "Copiar"}
              </button>
            </div>
            <pre className={styles.code} data-testid={`mcp-snippet-${snippet.id}`}>
              {snippet.body(url)}
            </pre>
          </section>
        ))}

        <p className={styles.note}>
          Na primeira utilização o agente abre o navegador para você aprovar a conexão (OAuth).
          As permissões nunca ultrapassam as suas: leitores seguem sem escrever.
        </p>
      </div>
    </div>
  );
}
