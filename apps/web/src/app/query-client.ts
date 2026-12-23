import { QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/core/http/client";
import { UNSAVED_KEY } from "@/core/http/create-once";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { keepSavedData } from "./saved-data.ts";

export function createQueryClient() {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      // La sesión venció con la app abierta: se pide iniciarla y después se vuelve a esta pantalla.
      onError: (error) => {
        if (error instanceof ApiError && error.status === 401) {
          queryClient.setQueryData(sessionQuery.queryKey, null);
        }
      },
    }),
    defaultOptions: {
      queries: {
        // Repetir una petición que el servidor ya rechazó da lo mismo; una caída suya sí puede pasar.
        retry: (failures, error) =>
          error instanceof ApiError && error.status >= 500 && failures < 2,
        // Sin conexión la petición falla y se dice, en vez de quedarse esperando sin avisar.
        networkMode: "always",
      },
      mutations: { networkMode: "always" },
    },
  });
  // Mientras la app siga abierta se recuerda qué alta quedó sin respuesta.
  queryClient.setQueryDefaults(UNSAVED_KEY, { gcTime: Infinity });
  keepSavedData(queryClient);
  return queryClient;
}
