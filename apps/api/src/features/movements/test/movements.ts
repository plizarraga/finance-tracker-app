import { type Movement, movementPageSchema, movementTotalsSchema } from "contract";
import type { MovementBody, MovementEditBody } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

type Query = Record<string, string>;
const search = (query: Query) => new URLSearchParams(query).toString();

/** Los movimientos de una persona, por la API. */
export function createMovements({ call }: TestClient) {
  const page = async (query: Query = {}) =>
    movementPageSchema.parse((await call("GET", `/movements?${search(query)}`)).body);

  return {
    page,
    /** Los nombres de la primera página, en su orden. */
    names: async (query: Query = {}) => (await page(query)).movements.map((m) => m.name),
    create: (body: MovementBody) => call<Movement>("POST", "/movements", body),
    edit: (id: string, body: MovementEditBody) => call<Movement>("PUT", `/movements/${id}`, body),
    remove: (id: string) => call("DELETE", `/movements/${id}`),
    totals: async (query: Query = {}) =>
      movementTotalsSchema.parse((await call("GET", `/movements/totals?${search(query)}`)).body)
        .totals,
  };
}
