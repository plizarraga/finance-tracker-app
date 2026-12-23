import { CirclePlus, List, type LucideIcon, Wallet } from "lucide-react";
import { NavLink, useLocation } from "react-router";
import { MONTH_PATH, REGISTER_PATH } from "@/core/config/paths";

const TABS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: REGISTER_PATH, label: "Registrar", icon: CirclePlus },
  { to: "/movimientos", label: "Movimientos", icon: List },
  { to: "/cuentas", label: "Cuentas", icon: Wallet },
];

/** Mes solo está en la barra de la computadora, y ahí vale como otra pestaña. */
export const isTab = (pathname: string) =>
  pathname === MONTH_PATH || TABS.some(({ to }) => to === pathname);

export function TabBar() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 bg-card pb-(--tab-bar-inset)">
      <div className="mx-auto grid max-w-[480px] grid-cols-3 px-4">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            // Tocar la pestaña en la que ya se está regresa al principio.
            onClick={() => pathname === to && window.scrollTo(0, 0)}
            className="flex h-15 flex-col items-center justify-center gap-1 text-xs leading-tight font-medium text-muted-foreground transition-opacity active:opacity-55 aria-[current=page]:text-primary"
          >
            <Icon aria-hidden className="size-6" strokeWidth={1.8} />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
