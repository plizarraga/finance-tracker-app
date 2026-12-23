import { useSyncExternalStore } from "react";
import { subscribeToClock } from "@/shared/hooks/useToday";

const MINUTE_MS = 60_000;

/** La hora, al minuto, que avanza sola mientras la pantalla está abierta. */
export const useNow = (): number =>
  useSyncExternalStore(subscribeToClock, () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS);
