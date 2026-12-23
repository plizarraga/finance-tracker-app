import { cardSchema, type CardStatement, type CreditLimit, type PurchaseMove } from "contract";
import type { CaptureBody } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

/** Las tarjetas de una persona, por la API. */
export const createCards = ({ call }: TestClient) => ({
  get: async (id: string, today: string) =>
    cardSchema.parse((await call("GET", `/cards/${id}?today=${today}`)).body),
  setLimit: (id: string, fromDate: string, cents: number) =>
    call<{ limits: CreditLimit[] }>("PUT", `/cards/${id}/limits/${fromDate}`, { cents }),
  capture: (id: string, date: string, body: CaptureBody) =>
    call<CardStatement>("PUT", `/cards/${id}/statements/${date}`, body),
  movePurchases: (id: string, date: string, body: PurchaseMove) =>
    call<CardStatement>("POST", `/cards/${id}/statements/${date}/purchases`, body),
});
