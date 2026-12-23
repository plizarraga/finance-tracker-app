import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MovementFilters } from "contract";
import { api, ApiError, send } from "@/core/http/client";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { saveFile } from "@/shared/utils/save-file";

type Export = { filters: MovementFilters; fileName: string };

/** Baja un CSV de los movimientos. No se guarda en caché: es una copia para la persona. */
export function useExport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ filters, fileName }: Export) => {
      const res = await send(api.movements.export.$get({ query: filters }));
      saveFile(await res.blob(), fileName);
    },
    // Una mutación no pasa por la caché de consultas, que es la que pide iniciar sesión otra vez.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        queryClient.setQueryData(sessionQuery.queryKey, null);
      }
    },
  });
}
