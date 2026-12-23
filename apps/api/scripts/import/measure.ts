import type { D1Database } from "@cloudflare/workers-types";
import type { MovementType } from "contract";
import { findAccounts } from "../../src/features/accounts/accounts.repository.ts";
import { findCategories } from "../../src/features/categories/categories.repository.ts";
import { sumMovements } from "../../src/features/movements/movements.repository.ts";
import { isStableId } from "./ids.ts";
import type { Total } from "./plan.ts";
import type { ImportData } from "./write.ts";

export const TYPE_NAMES: Record<MovementType, string> = {
  expense: "gastos",
  income: "ingresos",
  transfer: "transferencias",
  adjustment: "ajustes",
};
const TYPES = Object.keys(TYPE_NAMES) as MovementType[];

export type Measurement = {
  totals: Record<string, Record<MovementType, Total>>;
  accounts: { id: string; name: string; cents: number }[];
  categories: { id: string; name: string }[];
  /** Cuántos movimientos hay que no vienen de la importación. Ya están descontados. */
  appMovements: number;
};

/** Lo que la app muestra de lo importado, con sus mismas consultas, menos lo que se registró en ella. */
export async function measure(
  db: D1Database,
  userId: string,
  years: string[],
): Promise<Measurement> {
  const { results: own } = await db
    .prepare(
      `SELECT type, date, cents, account_id AS accountId, to_account_id AS toAccountId
       FROM movements WHERE user_id = ?1 AND source <> 'import'`,
    )
    .bind(userId)
    .all<{
      type: MovementType;
      date: string;
      cents: number;
      accountId: string;
      toAccountId: string | null;
    }>();

  const totals: Measurement["totals"] = {};
  for (const year of years) {
    const found = await sumMovements(db, userId, {
      from: `${year}-01-01`,
      to: `${year}-12-31`,
      groupBy: "none",
    });
    const ownInYear = own.filter(({ date }) => date.startsWith(year));
    const totalOf = (type: MovementType): Total => {
      const total = found.find((row) => row.type === type);
      const mine = ownInYear.filter((m) => m.type === type);
      return {
        count: (total?.count ?? 0) - mine.length,
        cents: mine.reduce((cents, m) => cents - m.cents, total?.cents ?? 0),
      };
    };
    totals[year] = {
      expense: totalOf("expense"),
      income: totalOf("income"),
      transfer: totalOf("transfer"),
      adjustment: totalOf("adjustment"),
    };
  }

  const accounts = (await findAccounts(db, userId)).map(
    ({ id, name, openingDate, balanceCents }) => {
      let cents = balanceCents;
      for (const m of own.filter(({ date }) => date >= openingDate)) {
        if (m.accountId === id) {
          cents -= m.type === "income" || m.type === "adjustment" ? m.cents : -m.cents;
        }
        if (m.toAccountId === id) cents -= m.cents;
      }
      return { id, name, cents };
    },
  );
  const categories = (await findCategories(db, userId)).map(({ id, name }) => ({ id, name }));
  return { totals, accounts, categories, appMovements: own.length };
}

/** En qué no coincide una base ya importada con la simulación. */
export function differences(
  data: ImportData,
  simulated: Measurement,
  actual: Measurement,
): string[] {
  const found: string[] = [];
  for (const [year, expected] of Object.entries(simulated.totals)) {
    for (const type of TYPES) {
      const total = actual.totals[year]?.[type];
      if (total?.count !== expected[type].count || total.cents !== expected[type].cents) {
        found.push(`${year}: los ${TYPE_NAMES[type]} no coinciden con la simulación.`);
      }
    }
  }
  for (const { id, name, cents } of simulated.accounts) {
    if (actual.accounts.find((account) => account.id === id)?.cents !== cents) {
      found.push(`El saldo de «${name}» no coincide con la simulación.`);
    }
  }
  const leftover = (what: string, rows: { id: string; name: string }[], kept: { id: string }[]) => {
    for (const { id, name } of rows) {
      if (isStableId(id) && !kept.some((row) => row.id === id)) {
        found.push(
          `Sobra la ${what} «${name}», de una importación anterior con otra configuración.`,
        );
      }
    }
  };
  leftover("cuenta", actual.accounts, data.accounts);
  leftover("categoría", actual.categories, data.categories);
  return found;
}
