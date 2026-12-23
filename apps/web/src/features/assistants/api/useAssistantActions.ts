import { useQueryClient } from "@tanstack/react-query";
import type { Assistant, AssistantChange, AssistantMovementChange, TokenTerm } from "contract";
import { api, ApiError, send } from "@/core/http/client";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { assistantsQuery } from "./assistants.queries.ts";
import { inPlainWords } from "./plain-errors.ts";

/** El formulario no puede reintentar: su `id` ya no se vuelve a usar. */
const deletedMeanwhile = () =>
  new ApiError(404, {
    error: {
      code: "assistant_not_found",
      message:
        "Este asistente se eliminó antes de ver su token. Sal de esta pantalla y conecta otro.",
    },
  });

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

  /** Queda en la lista ya cargada, para que no se vea lo de antes mientras llega la nueva. */
  const keep = (saved: Assistant) =>
    queryClient.setQueryData(assistantsQuery.queryKey, (list: Assistant[] | undefined) =>
      list?.map((one) => (one.id === saved.id ? saved : one)),
    );

  async function edit(id: string, json: AssistantChange) {
    const request = send(api.assistants[":id"].$patch({ param: { id }, json }));
    keep(await (await change(request)).json());
  }

  /**
   * El token nuevo, que solo existe en esta respuesta: quien llama lo muestra y no lo guarda. Dice cuál reemplaza, así
   * que un intento que llega tarde no deja sin efecto a otro que ya se enseñó.
   */
  async function changeToken(assistant: Assistant, expiresInDays: TokenTerm): Promise<string> {
    const { id, tokenVersion } = assistant;
    const json = { tokenVersion, expiresInDays };
    try {
      const request = send(api.assistants[":id"].token.$post({ param: { id }, json }));
      const { assistant: saved, token } = await (await request).json();
      keep(saved);
      void refresh();
      return token;
    } catch (error) {
      // Quizá sí se cambió. Con la lista ya al día, el siguiente intento reemplaza al que quedó.
      await refresh();
      throw error;
    }
  }

  /** El asistente ya se creó, pero su token se perdió con la respuesta: queda como se pidió ahora, con otro token. */
  async function reconnect(id: string, name: string, expiresInDays: TokenTerm) {
    const list = await queryClient.fetchQuery({ ...assistantsQuery, staleTime: 0 });
    const lost = list.find((one) => one.id === id);
    if (!lost) throw deletedMeanwhile();
    if (lost.name !== name) await edit(id, { name });
    return changeToken(lost, expiresInDays);
  }

  return {
    /** Su token, que solo existe en esta respuesta: quien llama lo muestra y no lo guarda. */
    connect: async (id: string, name: string, expiresInDays: TokenTerm): Promise<string> => {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      const json = { id, name, timeZone, expiresInDays };
      try {
        const { token } = await (await change(send(api.assistants.$post({ json })))).json();
        if (token) return token;
      } catch (error) {
        // El intento anterior llevaba otro nombre u otro plazo.
        if (!(error instanceof ApiError) || error.code !== "id_already_used") throw error;
      }
      return reconnect(id, name, expiresInDays);
    },
    changeToken,
    rename: (id: string, name: string) => edit(id, { name }),
    setCanRecord: (id: string, canRecord: boolean) => edit(id, { canRecord }),
    disconnect: async (id: string) => {
      await change(send(api.assistants[":id"].revoke.$post({ param: { id } })));
    },
    remove: async (id: string) => {
      await change(send(api.assistants[":id"].$delete({ param: { id } })));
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
