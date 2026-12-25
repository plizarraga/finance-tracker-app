import { lossOnSignOut } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { useSignOut } from "./api/session.queries.ts";

/** Cerrar la sesión en este teléfono, con lo que se pierde al hacerlo para decirlo antes. */
export function useLeave() {
  const { outbox, ...state } = useOutbox();
  const loss = lossOnSignOut(state);
  const signOut = useSignOut({ onSignedOut: outbox.forget });
  return { signOut, loss, action: loss ? "Cerrar sesión y perderlo" : "Cerrar sesión" };
}
