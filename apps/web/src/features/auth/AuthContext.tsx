import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { ApiError, api, setUnauthorizedHandler, type AuthUser } from "../../lib/api";
import { useUiStore } from "../../store/uiStore";
import type { PaletteName, ThemeName } from "../../ui/theme";
import styles from "./auth.module.css";

/**
 * Sessão no cliente (specs/user-auth e user-profile).
 *
 * O boot pergunta quem é o usuário (`/api/auth/me`); qualquer 401 em chamada
 * de dados limpa a sessão e volta ao login preservando a rota pretendida.
 * Não há autocadastro: contas só chegam por convite do administrador.
 */

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Troca otimista do usuário (nome, aparência, foto). */
  applyUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Localização sempre atual para o handler de 401, sem recriar o efeito a
  // cada navegação (e funcionando também em `MemoryRouter` nos testes).
  const locationRef = useRef(location);
  locationRef.current = location;

  // Enquanto o boot não termina, o próprio boot decide a sessão: um 401 do
  // `/api/auth/me` atrasado não pode derrubar um login que já aconteceu.
  const bootingRef = useRef(true);
  const sessionEpoch = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const epoch = sessionEpoch.current;

    void (async () => {
      try {
        const { user: me } = await api.me();
        if (cancelled || epoch !== sessionEpoch.current) return;
        setUser(me);
        setStatus("authenticated");
      } catch (error) {
        if (cancelled || epoch !== sessionEpoch.current) return;
        if (error instanceof ApiError && error.status !== 401) {
          // Falha de rede/servidor: não há sessão para aproveitar.
          setUser(null);
        }
        setStatus("anonymous");
      } finally {
        if (!cancelled) bootingRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (bootingRef.current) return;

      setUser(null);
      setStatus((current) => (current === "loading" ? current : "anonymous"));

      const current = locationRef.current;
      const path = `${current.pathname}${current.search}`;
      const isAuthRoute = path.startsWith("/login");
      if (!isAuthRoute) {
        navigate(`/login?next=${encodeURIComponent(path)}`, { replace: true });
      }
    });
    return () => setUnauthorizedHandler(undefined);
  }, [navigate]);

  const login = useCallback(async (email: string, password: string) => {
    sessionEpoch.current += 1;
    const { user: logged } = await api.login({ email, password });
    setUser(logged);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    sessionEpoch.current += 1;
    try {
      await api.logout();
    } finally {
      setUser(null);
      setStatus("anonymous");
      navigate("/login", { replace: true });
    }
  }, [navigate]);

  const applyUser = useCallback((next: AuthUser) => setUser(next), []);

  // Preferências vêm da conta: aplica tema e paleta no carregamento
  // (specs/user-profile — "Aparência guardada na conta"). O `localStorage` já
  // deu o boot instantâneo; aqui a verdade do servidor prevalece.
  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    const current = useUiStore.getState();
    if (current.theme !== user.theme) current.setTheme(user.theme as ThemeName);
    if (current.palette !== user.palette) current.setPalette(user.palette as PaletteName);
  }, [status, user]);

  const value: AuthContextValue = {
    status,
    user,
    login,
    logout,
    applyUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return context;
}

/**
 * Guarda as rotas autenticadas (specs/user-auth — "Sessão expirada").
 * Sem sessão, manda para o login com a rota pretendida em `next`.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <p data-testid="auth-loading" className={styles.loading}>
        Carregando…
      </p>
    );
  }

  if (status === "authenticated") return <>{children}</>;

  return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
}
