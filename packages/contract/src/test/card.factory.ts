import { faker } from "@faker-js/faker/locale/es_MX";
import type { z } from "zod";
import type { captureStatementSchema } from "../cards.schema.ts";
import { type AccountBody, buildNewAccount } from "./account.factory.ts";

/** Una tarjeta es una cuenta de crédito con día de corte. */
export const buildNewCard = (change: Partial<AccountBody> = {}): AccountBody =>
  buildNewAccount({
    kind: "credit",
    statementDay: faker.number.int({ min: 1, max: 28 }),
    ...change,
  });

/** Lo que se captura del banco en un corte. */
export type CaptureBody = z.input<typeof captureStatementSchema>;

/** `today` y `dueDate` dependen del corte que se prueba: por eso se piden. */
export const buildStatementCapture = (
  change: Pick<CaptureBody, "today" | "dueDate"> & Partial<CaptureBody>,
): CaptureBody => ({ bankCents: faker.number.int({ min: 1, max: 100_000 }), ...change });
