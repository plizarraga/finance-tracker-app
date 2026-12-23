import { screen } from "@testing-library/react";
import type { MovementTotal } from "contract";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { signedInApi } from "@/test/signed-in-api";
import { type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildMovement } from "./movement.factory.ts";

export const PAYROLL = buildAccount({ id: testId(101), name: "Nómina" });
export const CAFE = buildCategory({ id: testId(201), name: "Café" });
const CLOTHES = buildCategory({ id: testId(202), name: "Ropa" });

const total = (change: Partial<MovementTotal>): MovementTotal => ({
  type: "expense",
  key: null,
  toAccountId: null,
  cents: 30_000,
  count: 2,
  averageCents: 15_000,
  ...change,
});

/** Lo que suma cada grupo: Ropa es la única categoría usada, y cada año tuvo gastos en marzo y octubre. */
function totalsOf({ groupBy, from }: Record<string, string>) {
  if (groupBy === "category") return [total({ key: CLOTHES.id })];
  if (groupBy !== "month") return [total({})];
  const year = from?.slice(0, 4);
  return [total({ key: `${year}-03` }), total({ key: `${year}-10` })];
}

/** Toda búsqueda encuentra «Mocasines», salvo con `isEmpty`. */
export function searchApi({ isEmpty = false } = {}) {
  /** Lo que tarda en llegar cada búsqueda. Se cambia a media prueba. */
  const network = { arrival: async (): Promise<unknown> => undefined };
  const whenArrived =
    (handler: Handler): Handler =>
    async (...sent) => {
      await network.arrival();
      return handler(...sent);
    };
  const requests = stubApi({
    ...signedInApi({ accounts: () => [PAYROLL], categories: () => [CAFE, CLOTHES] }),
    "/movements": whenArrived(() => ({
      movements: isEmpty ? [] : [buildMovement({ name: "Mocasines" })],
      nextCursor: null,
    })),
    "/movements/totals": whenArrived((query) => ({ totals: isEmpty ? [] : totalsOf(query) })),
  });
  return { requests, network };
}

export const searchField = () =>
  screen.findByRole<HTMLInputElement>("searchbox", {
    name: "Buscar por nombre, categoría o cuenta",
  });
/** El mes o el año que está puesto. */
export const period = () =>
  screen.getAllByRole("button", { pressed: true }).map(({ textContent }) => textContent);
export const rows = () => screen.getAllByRole("listitem").map(({ textContent }) => textContent);
