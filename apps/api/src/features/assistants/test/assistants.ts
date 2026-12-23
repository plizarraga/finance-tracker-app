import {
  type Assistant,
  type AssistantChange,
  assistantChangePageSchema,
  assistantListSchema,
  type ChangeToken,
  type CreatedAssistant,
} from "contract";
import { type AssistantBody, buildNewAssistant } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

/** Los asistentes de una persona, por la API. */
export function createAssistants({ call }: TestClient) {
  const create = (body: AssistantBody) => call<CreatedAssistant>("POST", "/assistants", body);
  const edit = (id: string, change: AssistantChange) =>
    call<Assistant>("PATCH", `/assistants/${id}`, change);

  return {
    create,
    edit,
    changeToken: (id: string, change: ChangeToken) =>
      call<CreatedAssistant>("POST", `/assistants/${id}/token`, change),
    remove: (id: string) => call("DELETE", `/assistants/${id}`),
    revoke: (id: string) => call<Assistant>("POST", `/assistants/${id}/revoke`),
    undo: (id: string, changeId: string) =>
      call<{ alreadyUndone: boolean }>("POST", `/assistants/${id}/changes/${changeId}/undo`),
    list: async () => assistantListSchema.parse((await call("GET", "/assistants")).body).assistants,
    changes: async (query: Record<string, string> = {}) =>
      assistantChangePageSchema.parse(
        (await call("GET", `/assistants/changes?${new URLSearchParams(query).toString()}`)).body,
      ),
    /** Crea uno y devuelve su token, con el permiso que se pida. */
    async connect({ canRecord = false, ...body }: Partial<AssistantBody & { canRecord: boolean }>) {
      const { status, body: created } = await create(buildNewAssistant(body));
      if (status !== 201 || !created.token) {
        throw new Error(`No se creó el asistente de prueba: ${status}`);
      }
      const { id } = created.assistant;
      if (canRecord) await edit(id, { canRecord });
      return { id, token: created.token };
    },
  };
}
