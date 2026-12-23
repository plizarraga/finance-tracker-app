import { queryOptions, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";

/** Lo que solo ayuda a buscar: qué movimientos ya se vieron en el banco y qué pistas no eran. */
type ClosingNotes = { seen: string[]; discarded: string[] };

const EMPTY: ClosingNotes = { seen: [], discarded: [] };

/** Vive en memoria y nunca llega a la API: así sigue ahí al volver de registrar lo que faltaba. */
const notesQuery = (month: string, accountId: string) =>
  queryOptions<ClosingNotes>({
    queryKey: ["closing-notes", month, accountId],
    queryFn: skipToken,
    gcTime: Infinity,
  });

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
