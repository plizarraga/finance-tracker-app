import { type LucideIcon, MonitorSmartphone, Moon, Sun } from "lucide-react";

export type Theme = "auto" | "light" | "dark";

declare global {
  interface Window {
    /** Lo define `public/theme.js`, que aplica el tema antes del primer pintado. */
    appTheme?: { get: () => Theme; set: (theme: Theme) => void };
  }
}

export const THEMES: { theme: Theme; label: string; detail?: string; icon: LucideIcon }[] = [
  { theme: "light", label: "Modo claro", icon: Sun },
  { theme: "dark", label: "Modo oscuro", icon: Moon },
  {
    theme: "auto",
    label: "Configuración del sistema",
    detail: "La aplicación usará la misma configuración de tu sistema",
    icon: MonitorSmartphone,
  },
];

export const currentTheme = (): Theme => window.appTheme?.get() ?? "auto";
