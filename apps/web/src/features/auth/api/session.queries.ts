import type { Credentials, SessionUser } from "contract";
import { queryOptions, skipToken, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, send } from "@/core/http/client";

/** `null` es «sin sesión»; un error es que no se pudo saber. */
export async function fetchSession(): Promise<SessionUser | null> {
  try {
    const res = await send(api.session.$get());
    return (await res.json()).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: fetchSession,
  staleTime: 60_000,
});

/** Al abrir había datos guardados de una sesión: se pueden enseñar mientras se confirma que sigue valiendo. */
export const restoredQuery = queryOptions<boolean>({ queryKey: ["restored"], queryFn: skipToken });

export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: Credentials) => {
      await send(api.auth["sign-in"].email.$post({ json: credentials }));
      await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    },
  });
}

/** `onSignedOut` corre antes de salir de la pantalla. */
export function useSignOut({ onSignedOut }: { onSignedOut?: () => void } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await send(api.auth["sign-out"].$post());
      } catch (error) {
        // La sesión ya había vencido: el resultado es el mismo.
        if (!(error instanceof ApiError && error.status === 401)) throw error;
      }
    },
    // Lo demás que estaba en memoria lo quita `keepSavedData`, igual que cuando la sesión vence.
    onSuccess: () => {
      onSignedOut?.();
      queryClient.setQueryData(sessionQuery.queryKey, null);
    },
  });
}
