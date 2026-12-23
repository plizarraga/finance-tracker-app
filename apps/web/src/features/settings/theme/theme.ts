export type Theme = "auto" | "light" | "dark";

declare global {
  interface Window {
    /** Lo define `public/theme.js`, que aplica el tema antes del primer pintado. */
    appTheme?: { get: () => Theme; set: (theme: Theme) => void };
  }
}

export const THEMES: { theme: Theme; label: string; detail?: string }[] = [
  { theme: "auto", label: "Automático", detail: "Como tu teléfono" },
  { theme: "light", label: "Claro" },
  { theme: "dark", label: "Oscuro" },
];

export const currentTheme = (): Theme => window.appTheme?.get() ?? "auto";
