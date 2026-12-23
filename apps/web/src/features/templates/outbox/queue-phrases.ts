import type { QueuedMovement } from "./outbox-storage.ts";
import type { OutboxState } from "./outbox.ts";

/** Los que se mandan solos. */
export const countWaiting = (queue: QueuedMovement[]) =>
  queue.filter(({ rejection }) => !rejection).length;

/** Qué se pierde al cerrar sesión. Vacía si no hay nada que avisar. */
export function lossOnSignOut({ queue, isUndoing }: OutboxState): string {
  const lost = queue.filter(({ undone }) => !undone).length;
  if (lost > 0) {
    return lost === 1
      ? "1 está por enviarse y se va a perder: no quedará en tus cuentas."
      : `${lost} están por enviarse y se van a perder: no quedarán en tus cuentas.`;
  }
  return isUndoing ? "Falta borrar algo que deshiciste, y puede quedarse en tus cuentas." : "";
}

/** Al pedir la sesión: qué pasa con lo que se quedó. No dice qué es, porque puede leerlo otra persona. */
export function unsentAtLogin({ queue }: OutboxState): string {
  if (queue.length === 0) return "";
  return queue.length === 1
    ? "Hay 1 registro por enviar en este teléfono. Entra con la misma cuenta y se enviará solo. Si entra otra persona, se borra."
    : `Hay ${queue.length} registros por enviar en este teléfono. Entra con la misma cuenta y se enviarán solos. Si entra otra persona, se borran.`;
}

/** La línea de Registrar. Vacía si no hay nada que decir. */
export function statusLine({ queue, isOffline, isAllSent }: OutboxState): string {
  const stuck = queue.filter(({ undone }) => undone).length;
  const rejected = queue.filter(({ rejection, undone }) => rejection && !undone).length;
  const waiting = countWaiting(queue);
  if (queue.length === 0) {
    if (isOffline) return "Sin conexión. Lo que registres se enviará después.";
    return isAllSent ? "Ya se envió todo." : "";
  }
  return [
    isOffline && "Sin conexión.",
    rejected > 0 &&
      (rejected === 1 ? "1 no se pudo enviar." : `${rejected} no se pudieron enviar.`),
    stuck > 0 && (stuck === 1 ? "1 no se pudo borrar." : `${stuck} no se pudieron borrar.`),
    waiting > 0 && (isOffline ? sentLater(waiting) : `${waiting} por enviar.`),
  ]
    .filter(Boolean)
    .join(" ");
}

const sentLater = (count: number) =>
  count === 1 ? "1 se enviará después." : `${count} se enviarán después.`;
