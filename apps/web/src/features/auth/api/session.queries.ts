import type { Credentials, SessionUser } from "contract";
import { queryOptions, skipToken, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, send } from "@/core/http/client";

/** `null` es «sin sesión»; un error es que no se pudo saber. */
export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async (): Promise<SessionUser | null> => {
    try {
      const res = await send(api.session.$get());
      return (await res.json()).user;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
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

export function useSignOut() {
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
    onSuccess: () => {
      // Se va todo lo que estaba en memoria, no solo la sesión.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
      queryClient.setQueryData(sessionQuery.queryKey, null);
    },
  });
}
