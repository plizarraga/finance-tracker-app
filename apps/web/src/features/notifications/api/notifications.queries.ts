import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { NotificationKind, NotificationSettings } from "contract";
import { ApiError, api, send } from "@/core/http/client";
import { knownOrFetchedSession, sessionQuery } from "@/features/auth/api/session.queries";
import { activateDevice, deactivateDevice, inTurn, subscribedKey, unsubscribe } from "../device.ts";
import { saveChoice } from "../device-choice.ts";
import { confirmSession } from "./confirm-session.ts";

export const notificationsQuery = queryOptions({
  queryKey: ["notifications"],
  queryFn: async () => (await send(api.notifications.$get())).json(),
});

/** La suscripción que de verdad tiene este navegador: el servidor puede contar con una que aquí ya no está. */
export const deviceKeyQuery = queryOptions({ queryKey: ["device-key"], queryFn: subscribedKey });

/** Cambia lo que se ve con lo que ya contestó la API, salvo que la sesión haya terminado mientras tanto. */
export async function updateSettings(
  queryClient: QueryClient,
  change: Partial<Omit<NotificationSettings, "preferences">> & {
    preferences?: Partial<NotificationSettings["preferences"]>;
  },
): Promise<void> {
  // Una lectura que venía en camino traería lo de antes.
  await queryClient.cancelQueries(notificationsQuery);
  // Solo sin sesión: mientras no se confirma (`undefined`), lo que se guardó también se enseña.
  if (queryClient.getQueryData(sessionQuery.queryKey) === null) return;
  queryClient.setQueryData(
    notificationsQuery.queryKey,
    (settings) =>
      settings && {
        ...settings,
        ...change,
        preferences: { ...settings.preferences, ...change.preferences },
      },
  );
}

/** Enciende o apaga los avisos aquí. `permission` es la respuesta de la persona, pedida en el mismo toque. */
export function useSwitchDevice(device: { publicKey: string; deviceActive: boolean }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ isOn, permission }: { isOn: boolean; permission?: Promise<void> }) => {
      // Vale quien estaba al tocar: si se pidiera otra vez, podría contestar otra persona, que no tocó nada. Se
      // espera a la vez que el permiso, que puede negarse mientras tanto.
      const [user] = await Promise.all([knownOrFetchedSession(queryClient), permission]);
      const email = user?.email;
      return inTurn(async () => {
        if (!isOn) {
          // Antes de pedirlo: aunque se pierda la respuesta, no se vuelve a encender solo.
          if (email) await saveChoice(email, false);
          return (await deactivateDevice()).deviceActive;
        }
        const { deviceActive } = await activateDevice({
          ...device,
          confirmSession: () => confirmSession(queryClient, email),
        });
        if (email) await saveChoice(email, true);
        return deviceActive;
      });
    },
    onSuccess: async (deviceActive) => {
      await queryClient.invalidateQueries(deviceKeyQuery);
      await updateSettings(queryClient, { deviceActive });
    },
    onError: async () => {
      await queryClient.invalidateQueries(deviceKeyQuery);
      // Sin respuesta no se sabe cómo quedó: se pregunta.
      void queryClient.invalidateQueries(notificationsQuery);
    },
  });
}

export function useSavePreference(kind: NotificationKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (isOn: boolean) => {
      const res = await send(api.notifications.preferences.$patch({ json: { [kind]: isOn } }));
      return (await res.json()).preferences[kind];
    },
    // Solo la suya: otra que se guardó a la vez puede haber contestado antes.
    onSuccess: (isOn) => updateSettings(queryClient, { preferences: { [kind]: isOn } }),
    onError: () => void queryClient.invalidateQueries(notificationsQuery),
  });
}

const LOST = ["device_expired", "device_not_active"];

export function useSendTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => send(api.notifications.test.$post()),
    onError: async (error) => {
      if (!(error instanceof ApiError && LOST.includes(error.code))) return;
      await inTurn(unsubscribe);
      await queryClient.invalidateQueries(deviceKeyQuery);
      await updateSettings(queryClient, { deviceActive: false });
    },
  });
}
