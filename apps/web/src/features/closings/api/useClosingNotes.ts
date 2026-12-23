import {
  type QueryClient,
  queryOptions,
  skipToken,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

type ClosingNotes = {
  /** Lo que solo ayuda a buscar: qué movimientos ya se vieron en el banco y qué pistas no eran. */
  seen: string[];
  discarded: string[];
  /** Lo que sigue pendiente, cambiado antes de decir cuánto hay hoy. Se manda con la respuesta. */
  pendingIds?: string[] | undefined;
};

const EMPTY: ClosingNotes = { seen: [], discarded: [] };

/** Vive en memoria y nunca llega a la API: así sigue ahí al volver de registrar lo que faltaba. */
const notesQuery = (month: string, accountId: string) =>
  queryOptions<ClosingNotes>({
    queryKey: ["closing-notes", month, accountId],
    queryFn: skipToken,
    gcTime: Infinity,
  });

/** Cambia los pendientes que se mandarán al responder; sin lista, valen los del cierre. */
export const notePendings = (
  queryClient: QueryClient,
  { month, accountId }: { month: string; accountId: string },
  update: (noted: string[] | undefined) => string[] | undefined,
) =>
  void queryClient.setQueryData(notesQuery(month, accountId).queryKey, (current = EMPTY) => ({
    ...current,
    pendingIds: update(current.pendingIds),
  }));

export function useClosingNotes(month: string, accountId: string) {
  const queryClient = useQueryClient();
  const query = notesQuery(month, accountId);
  const notes = useQuery(query).data ?? EMPTY;
  const change = (update: (notes: ClosingNotes) => Partial<ClosingNotes>) =>
    void queryClient.setQueryData(query.queryKey, (current = EMPTY) => ({
      ...current,
      ...update(current),
    }));
  return {
    ...notes,
    toggleSeen: (id: string) =>
      change(({ seen }) => ({
        seen: seen.includes(id) ? seen.filter((one) => one !== id) : [...seen, id],
      })),
    discard: (hintId: string) => change(({ discarded }) => ({ discarded: [...discarded, hintId] })),
  };
}
