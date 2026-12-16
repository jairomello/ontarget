import type { ReactNode, SVGProps } from "react";

/**
 * Conjunto de ícones da aplicação (16px, traço 1.6, cantos arredondados).
 * Desenho interno para manter um único estilo visual sem dependência externa.
 */
export type IconName =
  | "arrow-up"
  | "arrow-down"
  | "arrow-left"
  | "chevron-right"
  | "chevron-down"
  | "indent"
  | "outdent"
  | "plus"
  | "list-plus"
  | "trash"
  | "users"
  | "team"
  | "layers"
  | "calendar-clock"
  | "download"
  | "braces"
  | "table"
  | "printer"
  | "panel-right"
  | "panel-top"
  | "funnel"
  | "eye"
  | "flag"
  | "activity"
  | "sun"
  | "monitor"
  | "moon"
  | "rows-2"
  | "rows-3"
  | "rows-1"
  | "square"
  | "cube"
  | "pen"
  | "plug";

const PATHS: Record<IconName, ReactNode> = {
  "arrow-up": <path d="M8 13V3m0 0L4.5 6.5M8 3l3.5 3.5" />,
  "arrow-down": <path d="M8 3v10m0 0l3.5-3.5M8 13L4.5 9.5" />,
  "arrow-left": <path d="M13 8H3m0 0l3.5-3.5M3 8l3.5 3.5" />,
  "chevron-right": <path d="m6 3 5 5-5 5" />,
  "chevron-down": <path d="m3 6 5 5 5-5" />,
  indent: (
    <>
      <path d="M3 4h10M8 8h5M3 12h10" />
      <path d="m3 6 2 2-2 2" />
    </>
  ),
  outdent: (
    <>
      <path d="M3 4h10M3 8h5M3 12h10" />
      <path d="m13 6-2 2 2 2" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  "list-plus": (
    <>
      <path d="M3 4h6M3 8h4M3 12h4" />
      <path d="M11 6v4M9 8h4" />
    </>
  ),
  trash: (
    <>
      <path d="M3 5h10M6 5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1" />
      <path d="M5 5l.5 8h5L11 5M7 8v3M9 8v3" />
    </>
  ),
  users: (
    <>
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M2 13c0-2 1.8-3 4-3s4 1 4 3" />
      <path d="M10.5 11c1.8.3 3.5 1.2 3.5 3" />
      <path d="M10 4.2a2 2 0 0 1 0 3.6" />
    </>
  ),
  team: (
    <>
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M4 13c0-2 1.8-3 4-3s4 1 4 3" />
      <path d="M2.5 6.5c0-1.4 1-2.5 2.2-2.5M13.5 6.5c0-1.4-1-2.5-2.2-2.5" />
    </>
  ),
  layers: <path d="m8 2 6 3-6 3-6-3 6-3M2 8l6 3 6-3M2 11l6 3 6-3" />,
  "calendar-clock": (
    <>
      <path d="M3 4h10v9H3zM3 7h10M5.5 2.5V4M10.5 2.5V4" />
      <path d="M8 9v1.2l1 .7" />
    </>
  ),
  download: (
    <>
      <path d="M8 2v7m0 0 3-3m-3 3L5 6" />
      <path d="M2.5 11.5v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1" />
    </>
  ),
  braces: (
    <>
      <path d="M6 3c-1.5 0-1.5 2-1.5 2.5S4 6.5 3 7c1 .5 1.5 1 1.5 1.5S4.5 11 6 11" />
      <path d="M10 3c1.5 0 1.5 2 1.5 2.5S12 6.5 13 7c-1 .5-1.5 1-1.5 1.5S11.5 11 10 11" />
    </>
  ),
  table: <path d="M3 4h10v8H3zM3 7h10M8 4v8" />,
  printer: (
    <>
      <path d="M5 2h6v3H5zM4 6h8v4h1.5v2H4.5v-2H4" />
      <path d="M4 10v2h8v-2M6 9h4" />
    </>
  ),
  "panel-right": <path d="M3 3h10v10H3zM10 3v10" />,
  "panel-top": <path d="M3 3h10v3H3zM3 6h10v7H3z" />,
  funnel: <path d="M2.5 3h11l-4.2 5v4.5L6.7 13V8z" />,
  eye: (
    <>
      <path d="M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z" />
      <circle cx="8" cy="8" r="1.5" />
    </>
  ),
  flag: <path d="M4 2v12M4 3h7l-1.5 2.5L11 8H4" />,
  activity: <path d="M2 8h2.5l2-4.5 2.5 9 2-4.5H14" />,
  sun: (
    <>
      <circle cx="8" cy="8" r="2.5" />
      <path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.8 3.8l1 1M11.2 11.2l1 1M3.8 12.2l1-1M11.2 4.8l1-1" />
    </>
  ),
  monitor: <path d="M2 3h12v8H2zM6 13h4M8 11v2" />,
  moon: <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5z" />,
  "rows-2": <path d="M3 4h10M3 7h10M3 10h10M3 13h10" />,
  "rows-3": <path d="M3 4h10M3 8h10M3 12h10" />,
  "rows-1": <path d="M3 5h10M3 11h10" />,
  square: <rect x="3" y="3" width="10" height="10" rx="2" />,
  cube: <path d="M8 2l6 3v6l-6 3-6-3V5zM2 5l6 3 6-3M8 8v6" />,
  pen: <path d="M3 13l3-1 7-7a1.5 1.5 0 0 0-2-2l-7 7z" />,
  plug: <path d="M6 2v4M10 2v4M4 6h8v2a4 4 0 0 1-4 4 4 4 0 0 1-4-4zM8 12v2" />,
};

export function Icon({
  name,
  size = 16,
  ...props
}: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {PATHS[name]}
    </svg>
  );
}
