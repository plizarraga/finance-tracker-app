import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { MONTH_PATH, REGISTER_PATH } from "@/core/config/paths";
import { UserCircle } from "@/features/auth/components/UserCircle";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { useDueCount } from "@/features/templates/api/useDueCount";
import { DueBubble } from "@/features/templates/components/DueBubble";
import { dueCountLabel } from "@/features/templates/utils/template-phrases";
import { currentPath } from "./current-path.ts";

const LINKS = [
  { to: MONTH_PATH, label: "Mes" },
  { to: "/movimientos", label: "Movimientos" },
  { to: "/cuentas", label: "Cuentas" },
  { to: "/registrar/plantillas", label: "Plantillas" },
];
const PATHS = [...LINKS.map(({ to }) => to), SETTINGS_PATH, REGISTER_PATH];

/** La navegación de la computadora. Va en el flujo de la página, así no tapa nada al desplazarse. */
export function TopBar() {
  const current = currentPath(useLocation().pathname, PATHS);
  const dueCount = useDueCount();
  const markAt = (path: string) => (path === current ? "page" : undefined);
  return (
    <nav aria-label="Principal" className="flex h-(--top-bar) items-center gap-1 px-6">
      {LINKS.map(({ to, label }) => (
        <Link
          key={to}
          to={to}
          aria-current={markAt(to)}
          className="flex h-12 items-center rounded-full px-4 font-medium text-secondary-foreground transition-opacity active:opacity-55 aria-[current=page]:text-primary"
        >
          {label}
        </Link>
      ))}
      <Button asChild variant="primary" className="relative ml-auto w-auto px-7">
        <Link
          to={REGISTER_PATH}
          aria-label={dueCount > 0 ? `Registrar, ${dueCountLabel(dueCount)}` : undefined}
          aria-current={markAt(REGISTER_PATH)}
        >
          Registrar
          <DueBubble count={dueCount} className="-top-1 right-1 ring-background" />
        </Link>
      </Button>
      <Button asChild variant="icon" className="ml-2">
        <Link to={SETTINGS_PATH} aria-label="Tú" aria-current={markAt(SETTINGS_PATH)}>
          <UserCircle size="bar" />
        </Link>
      </Button>
    </nav>
  );
}
