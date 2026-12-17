/**
 * Aparência da aplicação: tema (claro/escuro/auto) e paleta de cor.
 * A densidade de linhas é fixa (confortável); só o tema e a paleta são
 * configuráveis, aplicados no elemento raiz sem recarregar a página.
 *
 * Fonte: docs/Design.md §2 e PRD RF-P04.
 */

export type ThemeName = "light" | "dark" | "auto";
export type ResolvedTheme = "light" | "dark";
/** Paletas de cor (specs/ui-shell — "Paletas de cor"). */
export type PaletteName = "indigo" | "emerald" | "amber" | "slate" | "violet";
/** Estilos de barra do Gantt (specs/gantt-view — "Estilo das barras"). */
export type GanttStyle = "flat" | "relief" | "layers" | "comic";

export const THEMES: readonly ThemeName[] = ["light", "dark", "auto"];
export const PALETTES: readonly PaletteName[] = ["indigo", "emerald", "amber", "slate", "violet"];
export const GANTT_STYLES: readonly GanttStyle[] = ["flat", "relief", "layers", "comic"];

/** Rótulos dos estilos de barra do Gantt. */
export const GANTT_STYLE_LABELS: Record<GanttStyle, string> = {
  flat: "Plano",
  relief: "Relevo",
  layers: "Camadas",
  comic: "Cartoon",
};

/** Cor de amostragem de cada paleta (espelha o `--accent` do tokens.css). */
export const PALETTE_SWATCH: Record<PaletteName, string> = {
  indigo: "#5a45e6",
  emerald: "#047857",
  amber: "#b45309",
  slate: "#475569",
  violet: "#6d28d9",
};

/** Altura de linha fixa (px), espelhada em tokens.css (`--row-height`). */
export const ROW_HEIGHT = 28;

export interface Appearance {
  theme: ThemeName;
  palette: PaletteName;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "auto",
  palette: "indigo",
};

/** Resolve o tema efetivo a partir da preferência do sistema. */
export function resolveTheme(theme: ThemeName, prefersDark: boolean): ResolvedTheme {
  if (theme === "auto") return prefersDark ? "dark" : "light";
  return theme;
}

/**
 * Aplica tema e paleta ao elemento raiz, definindo `data-theme` e
 * `data-palette`.
 */
export function applyAppearance(root: HTMLElement, appearance: Appearance): ResolvedTheme {
  const prefersDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false;

  const resolved = resolveTheme(appearance.theme, prefersDark);
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-palette", appearance.palette);
  return resolved;
}
