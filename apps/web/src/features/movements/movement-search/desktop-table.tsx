import { type ComponentType, lazy, Suspense } from "react";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";

/** Aparte, para que el teléfono no baje lo que solo se ve en la computadora. */
const MovementTablePage = lazy(async () => ({
  default: (await import("./MovementTablePage.tsx")).MovementTablePage,
}));

/** En la computadora, la lista y Buscar son la misma pantalla: la tabla. En el teléfono queda `Phone`. */
export function withDesktopTable(Phone: ComponentType) {
  return function ByWidth() {
    if (!useIsDesktop()) return <Phone />;
    return (
      <Suspense fallback={null}>
        <MovementTablePage />
      </Suspense>
    );
  };
}
