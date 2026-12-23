import { localDate } from "contract";
import { useSyncExternalStore } from "react";

const CHECK_EVERY_MS = 30_000;

/** Avisa cada rato, para lo que depende de la hora. */
export function subscribeToClock(check: () => void) {
  // Con la app en segundo plano el teléfono detiene el reloj: también se revisa al volver.
  document.addEventListener("visibilitychange", check);
  const timer = setInterval(check, CHECK_EVERY_MS);
  return () => {
    document.removeEventListener("visibilitychange", check);
    clearInterval(timer);
  };
}

/** El día local, que se corrige solo si la app se queda abierta de un día a otro. */
export const useToday = (): string =>
  useSyncExternalStore(subscribeToClock, () => localDate(new Date()));
