import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError } from "../../lib/api";
import { useAuth } from "./AuthContext";
import styles from "./auth.module.css";

const highlights = [
  {
    title: "Planejamento de verdade.",
    text: "Criação e acompanhamento de cronogramas Gantt.",
  },
  {
    title: "Sinergia.",
    text: "Compartilhe seus cronogramas com seus colegas.",
  },
  {
    title: "Planeje com IA.",
    text: "Conecte seu assistente de IA ao ontarget via MCP e consulte os prazos do projeto em uma conversa.",
  },
];

function Highlights() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % highlights.length), 8000);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <aside className={styles.highlights} aria-label="Recursos do ontarget">
      <div className={styles.brand}>
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="5.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
        </svg>
        ontarget
      </div>
      <div className={styles.messages} aria-live={playing ? "off" : "polite"}>
        {highlights.map(({ title, text }, i) => (
          <div key={title} className={styles.message} aria-hidden={i !== index}>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
        ))}
      </div>
      <div className={styles.controls}>
        {highlights.map(({ title }, i) => (
          <button key={title} type="button" aria-label={title} aria-pressed={index === i}
            onClick={() => { setPlaying(false); setIndex(i); }} />
        ))}
        <button type="button" aria-label={playing ? "Pausar destaques" : "Reproduzir destaques"}
          onClick={() => setPlaying(!playing)}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={playing ? "M4 2h3v12H4zM9 2h3v12H9z" : "M4 2v12l10-6z"} />
          </svg>
        </button>
      </div>
    </aside>
  );
}

/**
 * Entrada (specs/user-auth — "Entrada com e-mail e senha").
 * A mensagem de falha vem do servidor e é genérica para qualquer credencial.
 * Não há autocadastro: contas só chegam por convite do administrador.
 */
export function LoginPage() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = new URLSearchParams(location.search).get("next") ?? "/";

  useEffect(() => {
    if (status === "authenticated") navigate(next, { replace: true });
  }, [status, next, navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (email.trim() === "" || password === "") {
      setError("Informe e-mail e senha");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(next, { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Não foi possível entrar. Tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <Highlights />
        <div className={styles.art} aria-hidden="true">
          <span /><span />
        </div>
        <section className={styles.login} aria-labelledby="login-title">
          <h1 id="login-title" className={styles.title}>
            Boas-vindas!
          </h1>
          <p className={styles.hint}>Entre com seu e-mail e senha para continuar.</p>

          <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
            <label className={styles.field} htmlFor="login-email">
              E-mail
              <input
                id="login-email"
                data-testid="login-email"
                className={styles.input}
                type="email"
                placeholder="voce@empresa.com"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className={styles.field} htmlFor="login-password">
              Senha
              <input
                id="login-password"
                data-testid="login-password"
                className={styles.input}
                type="password"
                placeholder="Sua senha"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>

            {error && (
              <p data-testid="login-error" className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button data-testid="login-submit" className={styles.submit} type="submit" disabled={busy}>
              {busy ? "Entrando…" : "Entrar"}
            </button>
          </form>

          <p className={styles.hint}>
            Acesso somente por convite. Solicite acesso ao administrador.
          </p>
        </section>
      </div>
    </main>
  );
}
