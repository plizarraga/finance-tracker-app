import { faker } from "@faker-js/faker/locale/es_MX";
import type { z } from "zod";
import type { createAccountSchema } from "../accounts.schema.ts";
import { uniqueName } from "./unique-name.ts";

/** Lo que se manda al crear una cuenta. */
export type AccountBody = z.input<typeof createAccountSchema>;

/** Una cuenta que no es de crédito. Para una tarjeta, `buildNewCard`. */
export const buildNewAccount = (change: Partial<AccountBody> = {}): AccountBody => ({
  name: uniqueName(),
  kind: faker.helpers.arrayElement(["checking", "cash"]),
  openingCents: 0,
  openingDate: "2026-01-01",
  ...change,
});
