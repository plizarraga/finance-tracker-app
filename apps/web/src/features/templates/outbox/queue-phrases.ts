import { isUnsent, type QueuedMovement, type QueuedStatus, statusOf } from "./outbox-storage.ts";
import type { OutboxState } from "./outbox.ts";

const count = (queue: QueuedMovement[], status: QueuedStatus) =>
  queue.filter((one) => statusOf(one) === status).length;

/** Qué se pierde al cerrar sesión. Vacía si no hay nada que avisar. */
export function lossOnSignOut({ queue, isUndoing }: OutboxState): string {
  const lost = queue.filter(isUnsent).length;
  if (lost > 0) {
    return lost === 1
      ? "1 está por enviarse y se va a perder: no va a quedar en tus cuentas."
      : `${lost} están por enviarse y se van a perder: no van a quedar en tus cuentas.`;
  }
  return isUndoing ? "Falta borrar algo que deshiciste, y puede quedarse en tus cuentas." : "";
}

/** Al pedir la sesión: qué pasa con lo que se quedó. No dice qué es, porque puede leerlo otra persona. */
export function unsentAtLogin({ queue, isOwnerless }: OutboxState): string {
  if (queue.length === 0) return "";
  const isOne = queue.length === 1;
  const unsent = `Hay ${isOne ? "1 movimiento" : `${queue.length} movimientos`} por enviar en este teléfono.`;
  if (isOwnerless) {
    return isOne
      ? `${unsent} No se sabe de quién es, así que se borra al entrar.`
      : `${unsent} No se sabe de quién son, así que se borran al entrar.`;
  }
  return isOne
    ? `${unsent} Entra con el mismo correo y se va a enviar solo. Si entra otra persona, se borra.`
    : `${unsent} Entra con el mismo correo y se van a enviar solos. Si entra otra persona, se borran.`;
}

/** La línea de Registrar. Vacía si no hay nada que decir. */
export function statusLine({ queue, isOffline, isAllSent }: OutboxState): string {
  const notUndone = count(queue, "notUndone");
  const rejected = count(queue, "rejected");
  const waiting = count(queue, "waiting");
  if (queue.length === 0) {
    if (isOffline) return "Sin conexión. Lo que registres se va a enviar después.";
    return isAllSent ? "Ya se envió todo." : "";
  }
  return [
    isOffline && "Sin conexión.",
    rejected > 0 &&
      (rejected === 1 ? "1 no se pudo enviar." : `${rejected} no se pudieron enviar.`),
    notUndone > 0 &&
      (notUndone === 1 ? "1 no se pudo borrar." : `${notUndone} no se pudieron borrar.`),
    waiting > 0 && (isOffline ? sentLater(waiting) : `${waiting} por enviar.`),
  ]
    .filter(Boolean)
    .join(" ");
}

const sentLater = (waiting: number) =>
  waiting === 1 ? "1 se va a enviar después." : `${waiting} se van a enviar después.`;
