import { useCallback } from "react";
import { useBeforeUnload, useBlocker } from "react-router";
import { ConfirmSheet, type Confirmation } from "@/shared/components/ConfirmSheet";

/** Mientras está puesto, salir de la pantalla pregunta antes. Quitarlo deja salir y cierra la pregunta. */
export function LeaveGuard(question: Omit<Confirmation, "onConfirm">) {
  const blocker = useBlocker(true);
  // Al recargar o cerrar la pestaña pregunta el navegador, con su propio texto.
  useBeforeUnload(useCallback((event) => event.preventDefault(), []));

  if (blocker.state !== "blocked") return null;
  return <ConfirmSheet {...question} onConfirm={blocker.proceed} onClose={blocker.reset} />;
}
