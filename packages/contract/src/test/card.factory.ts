import { faker } from "@faker-js/faker/locale/es_MX";
import type { StatementCapture } from "../cards.schema.ts";
import { type AccountBody, buildNewAccount } from "./account.factory.ts";

/** Una tarjeta sin día de corte: lo pone la prueba que lo necesita, porque de él salen sus fechas. */
export const buildNewCard = (change: Partial<AccountBody> = {}): AccountBody =>
  buildNewAccount({ kind: "credit", ...change });

/** Lo que se captura del banco en un corte. `today` y `dueDate` dependen del que se prueba: por eso se piden. */
export const buildStatementCapture = (
  change: Pick<StatementCapture, "today" | "dueDate"> & Partial<StatementCapture>,
): StatementCapture => ({ bankCents: faker.number.int({ min: 1, max: 100_000 }), ...change });
