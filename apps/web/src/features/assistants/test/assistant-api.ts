import {
  type Assistant,
  type AssistantMovementChange,
  createAssistantSchema,
  updateAssistantSchema,
} from "contract";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { signedInApi } from "@/test/signed-in-api";
import { type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildAssistant } from "./assistant.factory.ts";

/** Inventado: el de verdad tiene 43 caracteres. */
export const TOKEN = "ftmcp_token-inventado-para-pruebas";
export const CLAUDE = buildAssistant({ id: testId(1), name: "Claude" });

type Options = { assistants?: Assistant[]; changes?: AssistantMovementChange[] };
type Answer = "list" | "create" | "edit" | "revoke" | "changes" | "undo";

/**
 * Los asistentes de la persona, que cambian con lo que se manda, como en la API. `answers` se cambia a media prueba
 * para que algo falle o tarde.
 */
export function assistantApi({ assistants = [CLAUDE], changes = [] }: Options = {}) {
  const saved = { assistants, changes };
  const sent: Record<"created" | "edited", unknown[]> = { created: [], edited: [] };
  const change = (id: string, values: Partial<Assistant>) => {
    saved.assistants = saved.assistants.map((one) => (one.id === id ? { ...one, ...values } : one));
    return saved.assistants.find((one) => one.id === id);
  };
  const answers: Record<Answer, Handler> = {
    list: () => ({ assistants: saved.assistants }),
    create: (_query, body) => {
      const { id = "", name } = createAssistantSchema.parse(body);
      const assistant = buildAssistant({ id, name });
      saved.assistants = [assistant, ...saved.assistants];
      return { assistant, token: TOKEN };
    },
    edit: (_query, body, id) => change(id, updateAssistantSchema.parse(body) as Partial<Assistant>),
    revoke: (_query, _body, id) => change(id, { revokedAt: 1 }),
    changes: ({ assistantId }) => ({
      changes: saved.changes.filter((one) => !assistantId || one.assistantId === assistantId),
      nextCursor: null,
    }),
    undo: () => {
      saved.changes = saved.changes.map((one) => ({ ...one, undoneAt: 1 }));
      return { alreadyUndone: false };
    },
  };
  const undoPaths = changes.map(
    ({ id, assistantId }) => `POST /assistants/${assistantId}/changes/${id}/undo`,
  );
  const requests = stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: testId(101), name: "Nómina" }),
        buildAccount({ id: testId(102), name: "Efectivo", kind: "cash" }),
      ],
      categories: () => [buildCategory({ id: testId(201), name: "Hogar" })],
    }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/assistants": (...args) => answers.list(...args),
    "/assistants/changes": (...args) => answers.changes(...args),
    "POST /assistants": (...args) => {
      sent.created.push(createAssistantSchema.parse(args[1]));
      return answers.create(...args);
    },
    "PATCH /assistants/:id": (...args) => {
      sent.edited.push(updateAssistantSchema.parse(args[1]));
      return answers.edit(...args);
    },
    "POST /assistants/:id/revoke": (...args) => answers.revoke(...args),
    ...Object.fromEntries(
      undoPaths.map((path): [string, Handler] => [path, (...args) => answers.undo(...args)]),
    ),
  });
  return { requests, answers, saved, sent, undoPaths };
}
