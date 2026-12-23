import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";

const TABS: { to: string; label: string; icon: ReactNode }[] = [
  { to: REGISTER_PATH, label: "Registrar", icon: <path d="M12 5v14M5 12h14" /> },
  { to: "/movimientos", label: "Movimientos", icon: <path d="M5 7h14M5 12h14M5 17h9" /> },
  {
    to: "/cuentas",
    label: "Cuentas",
    icon: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10.5h18" />
      </>
    ),
  },
];

export const isTab = (pathname: string) => TABS.some(({ to }) => to === pathname);

export function TabBar() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 border-t bg-background pb-(--tab-bar-inset)"
    >
      <div className="mx-auto grid max-w-[480px] grid-cols-3 px-6">
        {TABS.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            // Tocar la pestaña en la que ya se está regresa al principio.
            onClick={() => pathname === to && window.scrollTo(0, 0)}
            className="flex h-15 flex-col items-center justify-center gap-1 text-xs leading-tight font-medium text-muted-foreground transition-opacity active:opacity-55 aria-[current=page]:text-primary"
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-6"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {icon}
            </svg>
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
