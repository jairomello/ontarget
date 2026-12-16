import { useEffect } from "react";
import {
  applyAppearance,
  PALETTES,
  type Appearance,
  type PaletteName,
  type ThemeName,
} from "./theme";
import { useUiStore } from "../store/uiStore";

const STORAGE_KEY = "ontarget.appearance";
/** Chave anterior ao rename; lida como fallback para não perder a preferência. */
const LEGACY_STORAGE_KEY = "e-project.appearance";

function isPalette(value: unknown): value is PaletteName {
  return typeof value === "string" && (PALETTES as readonly string[]).includes(value);
}

function readStored(): Partial<Appearance> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Appearance>;
    return {
      ...(parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "auto"
        ? { theme: parsed.theme }
        : {}),
      ...(isPalette(parsed.palette) ? { palette: parsed.palette } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Mantém tema e paleta (guardados no `uiStore`) aplicados ao documento e
 * persistidos localmente. O cache local dá o boot instantâneo; a preferência
 * da conta vem do servidor pelo `AuthProvider`
 * (specs/user-profile — "Aparência guardada na conta").
 *
 * A densidade de linhas não é mais configurável: só o modo confortável.
 */
export function useAppearance() {
  const theme = useUiStore((state) => state.theme);
  const palette = useUiStore((state) => state.palette);
  const ganttStyle = useUiStore((state) => state.ganttStyle);
  const setTheme = useUiStore((state) => state.setTheme);
  const setPalette = useUiStore((state) => state.setPalette);

  // Restaura a preferência salva uma única vez.
  useEffect(() => {
    const stored = readStored();
    const current = useUiStore.getState();
    if (stored.theme && stored.theme !== current.theme) current.setTheme(stored.theme);
    if (stored.palette && stored.palette !== current.palette) current.setPalette(stored.palette);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    applyAppearance(document.documentElement, { theme, palette });
    // estilo das barras do Gantt: atributo global para o CSS de variantes
    document.documentElement.setAttribute("data-gantt-style", ganttStyle);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme, palette }));
    } catch {
      // armazenamento indisponível: a sessão continua funcionando
    }
  }, [theme, palette, ganttStyle]);

  const appearance: Appearance = { theme, palette };

  return {
    appearance,
    setTheme: (next: ThemeName) => setTheme(next),
    setPalette: (next: PaletteName) => setPalette(next),
  };
}
