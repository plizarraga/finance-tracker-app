import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { NotificationKind, NotificationSettings } from "contract";
import { ApiError, api, send } from "@/core/http/client";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { activateDevice, deactivateDevice, inTurn, unsubscribe } from "../device.ts";
import { saveChoice } from "../device-choice.ts";

export const notificationsQuery = queryOptions({
  queryKey: ["notifications"],
  queryFn: async () => (await send(api.notifications.$get())).json(),
});

/** Cambia lo que se ve con lo que ya contestó la API, salvo que la sesión haya terminado mientras tanto. */
export async function updateSettings(
  queryClient: QueryClient,
  change: (settings: NotificationSettings) => NotificationSettings,
): Promise<void> {
  // Una lectura que venía en camino traería lo de antes.
  await queryClient.cancelQueries(notificationsQuery);
  if (!queryClient.getQueryData(sessionQuery.queryKey)) return;
  queryClient.setQueryData(notificationsQuery.queryKey, (settings) => settings && change(settings));
}

/** Enciende o apaga los avisos aquí. `permission` es la respuesta de la persona, pedida en el mismo toque. */
export function useSwitchDevice(settings: NotificationSettings) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ isOn, permission }: { isOn: boolean; permission?: Promise<void> }) => {
      await permission;
      const user = await queryClient.ensureQueryData(sessionQuery);
      return inTurn(async () => {
        const { deviceActive } = await (isOn ? activateDevice(settings) : deactivateDevice());
        if (user) await saveChoice(user.email, isOn);
        return deviceActive;
      });
    },
    onSuccess: (deviceActive) =>
      updateSettings(queryClient, (saved) => ({ ...saved, deviceActive })),
    // Sin respuesta no se sabe cómo quedó: se pregunta.
    onError: () => void queryClient.invalidateQueries(notificationsQuery),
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
    onSuccess: (isOn) =>
      updateSettings(queryClient, (saved) => ({
        ...saved,
        preferences: { ...saved.preferences, [kind]: isOn },
      })),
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
      await updateSettings(queryClient, (saved) => ({ ...saved, deviceActive: false }));
    },
  });
}
