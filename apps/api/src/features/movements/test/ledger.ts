import {
  type Account,
  accountListSchema,
  type Category,
  type Movement,
  movementPageSchema,
  movementTotalsSchema,
} from "contract";
import type { TestClient } from "../../../test/client.ts";

export const OPENING = "2026-01-01";

/** Cuentas y categorías inventadas de una persona, y atajos para usar sus movimientos por la API. */
export async function createLedger(client: TestClient) {
  const account = async (name: string, change: object = {}) => {
    const body = { name, kind: "checking", openingCents: 0, openingDate: OPENING, ...change };
    return (await client.call<Account>("POST", "/accounts", body)).body.id;
  };
  const category = async (name: string, kind = "expense") =>
    (await client.call<Category>("POST", "/categories", { name, kind })).body.id;

  const bank = await account("Débito", { openingCents: 100_000 });
  const cash = await account("Efectivo", { kind: "cash", openingCents: 20_000 });
  const card = await account("Tarjeta", { kind: "credit", openingCents: -30_000 });
  const food = await category("Comida");
  const salary = await category("Sueldo", "income");

  const expense = (change: object = {}) => ({
    type: "expense",
    date: "2026-03-10",
    cents: 1_000,
    accountId: bank,
    categoryId: food,
    ...change,
  });
  const income = (change: object = {}) =>
    expense({ type: "income", cents: 5_000, categoryId: salary, ...change });
  const transfer = (change: object = {}) => ({
    type: "transfer",
    date: "2026-03-10",
    cents: 2_000,
    accountId: bank,
    toAccountId: cash,
    ...change,
  });
  const adjustment = (change: object = {}) => ({
    type: "adjustment",
    date: "2026-03-10",
    cents: -300,
    accountId: bank,
    note: "Conteo",
    ...change,
  });

  return {
    client,
    account,
    category,
    bank,
    cash,
    card,
    food,
    salary,
    expense,
    income,
    transfer,
    adjustment,
    create: (body: object) => client.call<Movement>("POST", "/movements", body),
    edit: (id: string, body: object) => client.call<Movement>("PUT", `/movements/${id}`, body),
    remove: (id: string) => client.call("DELETE", `/movements/${id}`),
    async page(query: Record<string, string> = {}) {
      const path = `/movements?${new URLSearchParams(query).toString()}`;
      return movementPageSchema.parse((await client.call("GET", path)).body);
    },
    async totals(query: Record<string, string> = {}) {
      const path = `/movements/totals?${new URLSearchParams(query).toString()}`;
      return movementTotalsSchema.parse((await client.call("GET", path)).body).totals;
    },
    async balances(): Promise<Record<string, number>> {
      const { accounts } = accountListSchema.parse((await client.call("GET", "/accounts")).body);
      return Object.fromEntries(accounts.map((a) => [a.name, a.balanceCents]));
    },
  };
}

export type Ledger = Awaited<ReturnType<typeof createLedger>>;
