import type { QueryClient } from "@tanstack/react-query";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { notificationsQuery, updateSettings } from "./api/notifications.queries.ts";
import { activateDevice, closeNotices, deviceSupport, inTurn, unsubscribe } from "./device.ts";
import { canReactivate } from "./device-choice.ts";

/**
 * Los avisos son de una sesión (ADR 0013). Cada vez que empieza una los vuelve a activar aquí, si la persona ya los
 * tenía; al terminar, quita lo que quedaba de ella. Escucha la sesión confirmada por el servidor, así que no retrasa
 * lo primero que se pinta ni depende de la pantalla.
 */
export function keepDevice(queryClient: QueryClient): void {
  const { queryKey } = sessionQuery;
  let person: string | undefined;
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if ((event.query.queryKey as unknown[])[0] !== queryKey[0]) return;
    const email = queryClient.getQueryData(queryKey)?.email;
    if (email !== undefined && email === person) return;
    person = email;
    // Si algo falla no se dice: la pantalla de Notificaciones enseña cómo quedó, y la siguiente vez se intenta.
    (email === undefined ? forget() : reactivate(queryClient, email)).catch(() => {});
  });
}

async function forget() {
  if (!("serviceWorker" in navigator && "locks" in navigator)) return;
  await inTurn(async () => {
    await unsubscribe();
    await closeNotices();
  });
}

async function reactivate(queryClient: QueryClient, email: string) {
  if (deviceSupport() !== "ready" || Notification.permission !== "granted") return;
  await inTurn(async () => {
    if (!(await canReactivate(email))) return;
    const settings = await queryClient.fetchQuery(notificationsQuery);
    // La sesión pudo terminar mientras tanto.
    if (queryClient.getQueryData(sessionQuery.queryKey)?.email !== email) return;
    if (!settings.publicKey) return;
    const { deviceActive } = await activateDevice(settings);
    await updateSettings(queryClient, (saved) => ({ ...saved, deviceActive }));
  });
}
