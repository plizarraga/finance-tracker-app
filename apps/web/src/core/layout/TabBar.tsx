import { CirclePlus, List, type LucideIcon, Wallet } from "lucide-react";
import { Link, useLocation } from "react-router";
import { MONTH_PATH, REGISTER_PATH } from "@/core/config/paths";
import { UserCircle } from "@/features/auth/components/UserCircle";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { useDueCount } from "@/features/templates/api/useDueCount";
import { DueBubble } from "@/features/templates/components/DueBubble";
import { dueCountLabel } from "@/features/templates/utils/template-phrases";
import { currentPath } from "./current-path.ts";

/** Sin icono lleva el círculo de la persona. */
const TABS: { to: string; label: string; icon?: LucideIcon }[] = [
  { to: REGISTER_PATH, label: "Registrar", icon: CirclePlus },
  { to: "/movimientos", label: "Movimientos", icon: List },
  { to: "/cuentas", label: "Cuentas", icon: Wallet },
  { to: SETTINGS_PATH, label: "Tú" },
];
const PATHS = TABS.map(({ to }) => to);

/** Mes solo está en la barra de la computadora, y ahí vale como otra pestaña. */
export const isTab = (pathname: string) => pathname === MONTH_PATH || PATHS.includes(pathname);

export function TabBar() {
  const { pathname } = useLocation();
  const current = currentPath(pathname, PATHS);
  const dueCount = useDueCount();
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 bg-card pb-(--tab-bar-inset)">
      {/* Con más margen a los lados, a 320 px no caben los cuatro nombres. */}
      <div className="mx-auto grid max-w-[480px] grid-cols-4 px-1">
        {TABS.map(({ to, label, icon: Icon }) => {
          const due = to === REGISTER_PATH ? dueCount : 0;
          return (
            <Link
              key={to}
              to={to}
              aria-label={due > 0 ? `${label}, ${dueCountLabel(due)}` : undefined}
              aria-current={to === current ? "page" : undefined}
              // Tocar la pestaña en la que ya se está regresa al principio.
              onClick={() => pathname === to && window.scrollTo(0, 0)}
              className="flex h-15 flex-col items-center justify-center gap-1 text-xs leading-tight font-medium text-muted-foreground transition-opacity active:opacity-55 aria-[current=page]:text-primary"
            >
              {Icon ? (
                <span className="relative">
                  <Icon aria-hidden className="size-6" strokeWidth={1.8} />
                  <DueBubble count={due} className="-top-1.5 left-3.5 ring-card" />
                </span>
              ) : (
                <UserCircle size="tab" />
              )}
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
