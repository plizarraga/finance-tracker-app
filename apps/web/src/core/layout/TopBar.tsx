import { Settings } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { MONTH_PATH, REGISTER_PATH } from "@/core/config/paths";

const LINKS = [
  { to: MONTH_PATH, label: "Mes" },
  { to: "/movimientos", label: "Movimientos" },
  { to: "/cuentas", label: "Cuentas" },
  { to: "/registrar/plantillas", label: "Plantillas" },
];
const SETTINGS = "/cuentas/ajustes";
const PATHS = [...LINKS.map(({ to }) => to), SETTINGS, REGISTER_PATH];

/** Plantillas y Preferencias viven bajo la dirección de otra: gana la más específica, para no marcar dos. */
const currentOf = (pathname: string) =>
  PATHS.filter((path) => pathname === path || pathname.startsWith(`${path}/`)).toSorted(
    (a, b) => b.length - a.length,
  )[0];

/** La navegación de la computadora. Va en el flujo de la página, así no tapa nada al desplazarse. */
export function TopBar() {
  const current = currentOf(useLocation().pathname);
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
      <Button asChild variant="icon" className="ml-auto aria-[current=page]:text-primary">
        <Link to={SETTINGS} aria-label="Preferencias" aria-current={markAt(SETTINGS)}>
          <Settings aria-hidden strokeWidth={1.8} />
        </Link>
      </Button>
      <Button asChild variant="primary" className="ml-2 w-auto px-7">
        <Link to={REGISTER_PATH} aria-current={markAt(REGISTER_PATH)}>
          Registrar
        </Link>
      </Button>
    </nav>
  );
}
