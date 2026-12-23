import { type Account, createAccountSchema, updateAccountSchema } from "contract";
import { signedInApi } from "@/test/signed-in-api";
import { type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { accountPath } from "../account-paths.ts";
import { buildAccount } from "./account.factory.ts";

export const CARD = buildAccount({
  id: testId(1),
  name: "Tarjeta",
  kind: "credit",
  openingCents: -843_000,
  openingDate: "2026-01-01",
});
export const EDIT_CARD = accountPath(CARD.id);
export const ARCHIVE_CARD = `POST /accounts/${CARD.id}/archive`;

/** Solo hay una cuenta, la tarjeta. `answers` es lo que responde al crear y al editar, y se cambia a media prueba. */
export function accountApi(change: Partial<Account> = {}) {
  let card = { ...CARD, ...change };
  const answers: Record<"create" | "edit", Handler> = { create: () => ({}), edit: () => ({}) };
  const created: unknown[] = [];
  const edited: unknown[] = [];
  const requests = stubApi({
    ...signedInApi({ accounts: () => [card] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "POST /accounts": (query, body, id) => {
      created.push(createAccountSchema.parse(body));
      return answers.create(query, body, id);
    },
    [`PATCH /accounts/${CARD.id}`]: (query, body, id) => {
      edited.push(updateAccountSchema.parse(body));
      return answers.edit(query, body, id);
    },
    [ARCHIVE_CARD]: () => (card = { ...card, archived: true }),
  });
  return { requests, answers, created, edited };
}
