import type { Category } from "contract";
import { type AccountBody, buildNewAccount, buildNewCard, buildNewCategory } from "contract/test";
import type { TestClient } from "../../../test/client.ts";
import { createAccounts } from "../../accounts/test/accounts.ts";
import { createCategories } from "../../categories/test/categories.ts";
import { ledgerMovements } from "./ledger-movements.ts";
import { createMovements } from "./movements.ts";

export const OPENING = "2026-01-01";

/** El saldo de apertura de cada cuenta del libro, con la misma forma que `balances`. */
export type Openings = Record<"Débito" | "Efectivo" | "Tarjeta", number>;

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };

/** El id de lo que se acaba de crear. Sin él no hay libro, y la prueba no podría seguir. */
const idOf = ({ status, body }: { status: number; body: { id: string } }) => {
  if (status !== 201) throw new Error(`No se preparó el libro de prueba: ${status}`);
  return body.id;
};

/**
 * Crea por la API las cuentas y categorías inventadas de una persona, y junta los atajos para usarlas. La prueba que
 * compara saldos pasa sus `openings`, para que se vea de dónde sale lo que espera.
 */
export async function createLedger(client: TestClient, openings = OPENINGS) {
  const accounts = createAccounts(client);
  const categories = createCategories(client);
  const account = async (name: string, change: Partial<AccountBody> = {}) =>
    idOf(
      await accounts.create(
        buildNewAccount({ name, kind: "checking", openingDate: OPENING, ...change }),
      ),
    );
  const category = async (name: string, kind: Category["kind"] = "expense") =>
    idOf(await categories.create(buildNewCategory({ name, kind })));
  const card = buildNewCard({
    name: "Tarjeta",
    openingCents: openings.Tarjeta,
    openingDate: OPENING,
  });

  const ids = {
    bank: await account("Débito", { openingCents: openings.Débito }),
    cash: await account("Efectivo", { kind: "cash", openingCents: openings.Efectivo }),
    card: idOf(await accounts.create(card)),
    food: await category("Comida"),
    salary: await category("Sueldo", "income"),
  };

  return {
    client,
    accounts,
    categories,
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
