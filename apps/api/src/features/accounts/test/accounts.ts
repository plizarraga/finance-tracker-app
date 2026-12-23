import { type Account, type AccountChange, accountListSchema } from "contract";
import type { AccountBody } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

/** Las cuentas de una persona, por la API. */
export const createAccounts = ({ call }: TestClient) => ({
  create: (body: AccountBody) => call<Account>("POST", "/accounts", body),
  edit: (id: string, change: AccountChange) => call<Account>("PATCH", `/accounts/${id}`, change),
  archive: (id: string) => call<Account>("POST", `/accounts/${id}/archive`),
  restore: (id: string) => call<Account>("POST", `/accounts/${id}/restore`),
  list: async () => accountListSchema.parse((await call("GET", "/accounts")).body).accounts,
});
