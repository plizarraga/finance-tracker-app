import { useQueryClient } from "@tanstack/react-query";
import type { Assistant, AssistantChange, AssistantMovementChange } from "contract";
import { api, ApiError, send } from "@/core/http/client";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { assistantsQuery } from "./assistants.queries.ts";
import { inPlainWords } from "./plain-errors.ts";

/** Lo que cambia a un asistente o a lo que hizo. */
export function useAssistantActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["assistants"] });

  /** Se actualiza también si falló: puede que ya se haya desconectado en otra pestaña. */
  async function change<T>(request: Promise<T>): Promise<T> {
    try {
      return await inPlainWords(request);
    } finally {
      void refresh();
    }
  }

  async function edit(id: string, json: AssistantChange) {
    const request = send(api.assistants[":id"].$patch({ param: { id }, json }));
    const saved = await (await change(request)).json();
    // Queda en la lista ya cargada, para que no se vea lo de antes mientras llega la nueva.
    queryClient.setQueryData(assistantsQuery.queryKey, (list: Assistant[] | undefined) =>
      list?.map((one) => (one.id === id ? saved : one)),
    );
  }

  return {
    /**
     * Su token, que solo existe en esta respuesta: quien llama lo muestra y no lo guarda. `null` si un intento anterior
     * sí lo había creado: ese ya no se puede ver.
     */
    connect: async (id: string, name: string): Promise<string | null> => {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      try {
        const request = send(api.assistants.$post({ json: { id, name, timeZone } }));
        return (await (await change(request)).json()).token;
      } catch (error) {
        // El intento anterior llevaba otro nombre.
        if (error instanceof ApiError && error.code === "id_already_used") return null;
        throw error;
      }
    },
    rename: (id: string, name: string) => edit(id, { name }),
    setCanRecord: (id: string, canRecord: boolean) => edit(id, { canRecord }),
    disconnect: async (id: string) => {
      await change(send(api.assistants[":id"].revoke.$post({ param: { id } })));
    },
    undo: async ({ id: changeId, assistantId: id }: AssistantMovementChange) => {
      const { undo } = api.assistants[":id"].changes[":changeId"];
      try {
        await inPlainWords(thenRefresh(queryClient, send(undo.$post({ param: { id, changeId } }))));
      } finally {
        // Con la lista ya al día: el botón no debe volver a ofrecer lo que ya se deshizo.
        await refresh();
      }
    },
  };
}
