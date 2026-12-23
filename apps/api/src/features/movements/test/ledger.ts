import type { Category } from "contract";
import { type AccountBody, buildNewAccount, buildNewCard, buildNewCategory } from "contract/test";
import type { TestClient } from "../../../test/client.ts";
import { createAccounts } from "../../accounts/test/accounts.ts";
import { createCategories } from "../../categories/test/categories.ts";
import { ledgerMovements } from "./ledger-movements.ts";
import { createMovements } from "./movements.ts";

export const OPENING = "2026-01-01";

/** Crea por la API las cuentas y categorías inventadas de una persona, y junta los atajos para usarlas. */
export async function createLedger(client: TestClient) {
  const accounts = createAccounts(client);
  const categories = createCategories(client);
  const addAccount = async (account: AccountBody) => {
    const { status, body } = await accounts.create(account);
    if (status !== 201) throw new Error(`No se creó la cuenta de prueba: ${status}`);
    return body.id;
  };
  const account = (name: string, change: Partial<AccountBody> = {}) =>
    addAccount(buildNewAccount({ name, kind: "checking", openingDate: OPENING, ...change }));
  const category = async (name: string, kind: Category["kind"] = "expense") => {
    const { status, body } = await categories.create(buildNewCategory({ name, kind }));
    if (status !== 201) throw new Error(`No se creó la categoría de prueba: ${status}`);
    return body.id;
  };

  const ids = {
    bank: await account("Débito", { openingCents: 100_000 }),
    cash: await account("Efectivo", { kind: "cash", openingCents: 20_000 }),
    // Sin día de corte: lo pone la prueba que lo necesita.
    card: await addAccount(
      buildNewCard({
        name: "Tarjeta",
        openingCents: -30_000,
        openingDate: OPENING,
        statementDay: null,
      }),
    ),
    food: await category("Comida"),
    salary: await category("Sueldo", "income"),
  };

  return {
    client,
    account,
    category,
    ...ids,
    ...ledgerMovements(ids),
    ...createMovements(client),
    balances: async (): Promise<Record<string, number>> =>
      Object.fromEntries((await accounts.list()).map((a) => [a.name, a.balanceCents])),
  };
}

export type Ledger = Awaited<ReturnType<typeof createLedger>>;
