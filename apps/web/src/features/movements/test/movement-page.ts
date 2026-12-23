import { waitFor } from "@testing-library/react";
import type { Category, Movement } from "contract";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { follow } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildMovement } from "./movement.factory.ts";

/** Una compra de noviembre que salió de una plantilla. */
export const GROCERIES = buildMovement({
  date: "2026-11-03",
  categoryId: testId(201),
  templateId: testId(301),
  templateDueDate: "2026-11-01",
});
export const HOME = buildCategory({ id: testId(201), name: "Hogar" });
export const FOOD = buildCategory({ id: testId(202), name: "Comida" });

type Options = { movement?: Movement; categories?: Category[] };

/** La lista tiene ese movimiento. `sent` es lo que se le escribió a la API, en orden. */
export function movementApi({ movement = GROCERIES, categories = [HOME, FOOD] }: Options = {}) {
  /** `list` es lo que responde la lista, y `write`, un `fail()` en vez de lo guardado. Se cambian a media prueba. */
  const answers = {
    list: (): unknown => ({ movements: [movement], nextCursor: null }),
    write: (): Response | undefined => undefined,
  };
  const sent: { method: string; id: string; body: unknown }[] = [];
  const record =
    (method: string, respond: (body: object, id: string) => unknown) =>
    (_query: unknown, body: unknown, id: string) => {
      sent.push({ method, id, body });
      return answers.write() ?? respond(body as object, id);
    };
  const requests = stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: testId(101), name: "Nómina", openingDate: "2026-06-01" }),
        buildAccount({ id: testId(102), name: "Efectivo" }),
      ],
      categories: () => categories,
    }),
    "/templates": () => ({ templates: [] }),
    "/movements": () => answers.list(),
    "/movements/totals": () => ({ totals: [] }),
    "POST /movements": record("POST", (body) => body),
    "PUT /movements/:id": record("PUT", (body, id) => ({ ...movement, ...body, id })),
    "DELETE /movements/:id": record("DELETE", () => undefined),
  });
  return { answers, sent, requests };
}

/** Lo abre tocando su fila en Movimientos. */
export async function openMovement() {
  const router = openApp("/movimientos");
  await follow(/Despensa|Ajuste/);
  await waitFor(() => {
    if (!router.state.location.pathname.startsWith("/movimientos/0"))
      throw new Error("La fila no abrió el movimiento");
  });
  return router;
}
