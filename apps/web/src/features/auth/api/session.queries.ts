import type { Credentials, SessionUser } from "contract";
import {
  type QueryClient,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, api, send } from "@/core/http/client";
import { signInWithPasskey } from "@/features/passkeys/api/passkey-actions";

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

/** La sesión que hay en memoria, aunque sea de hace rato. Solo se pide si todavía no se confirma ninguna. */
export const knownOrFetchedSession = (queryClient: QueryClient): Promise<SessionUser | null> =>
  queryClient.ensureQueryData(sessionQuery);

/** El nombre guardado en el teléfono, sin el correo. Lo pone `app/saved-data.ts`; nunca se pide a la API. */
export const savedNameQuery = queryOptions<string>({
  queryKey: ["user-name"],
  queryFn: skipToken,
  gcTime: Infinity,
});

/**
 * El nombre de la persona, con el guardado mientras llega. `undefined` mientras no se sabe; vacío si no se
 * pudo saber. Solo lee lo que ya pidió `RequireSession`, sin volver a pedirlo en cada pantalla.
 */
export function useUserName(): string | undefined {
  const { data, errorUpdateCount } = useQuery({ ...sessionQuery, enabled: false });
  const { data: savedName } = useQuery(savedNameQuery);
  // La cuenta de errores no vuelve a cero al reintentar: así no se alterna entre no saber y no poder.
  return data?.name ?? savedName ?? (errorUpdateCount > 0 ? "" : undefined);
}

/** Al abrir había datos guardados de una sesión: se pueden enseñar mientras se confirma que sigue valiendo. */
export const restoredQuery = queryOptions<boolean>({ queryKey: ["restored"], queryFn: skipToken });

/** Al entrar se vuelve a pedir la sesión, que es lo que cambia de pantalla. */
function useEnter<T>(enter: (value: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: T) => {
      await enter(value);
      await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    },
  });
}

export const useSignIn = () =>
  useEnter((credentials: Credentials) =>
    send(api.auth["sign-in"].email.$post({ json: credentials })),
  );

export const usePasskeySignIn = () => useEnter<void>(signInWithPasskey);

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
