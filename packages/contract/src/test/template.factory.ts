import { faker } from "@faker-js/faker/locale/es_MX";
import type { z } from "zod";
import type { createTemplateSchema, Template, updateTemplateSchema } from "../templates.schema.ts";
import { uniqueName } from "./unique-name.ts";

/** Lo que se manda al crear una plantilla. */
export type TemplateBody = z.input<typeof createTemplateSchema>;
/** Lo que se manda al editarla. */
export type TemplateEditBody = z.input<typeof updateTemplateSchema>;

type BodyOf<T extends TemplateBody["type"]> = Extract<TemplateBody, { type: T }>;
export type ExpenseTemplateBody = BodyOf<"expense">;
export type TransferTemplateBody = BodyOf<"transfer">;

export const buildNewTemplate = (
  change: Partial<ExpenseTemplateBody> = {},
): ExpenseTemplateBody => ({
  type: "expense",
  name: uniqueName(),
  accountId: faker.string.uuid(),
  categoryId: faker.string.uuid(),
  ...change,
});

export const buildNewTransferTemplate = (
  change: Partial<TransferTemplateBody> = {},
): TransferTemplateBody => ({
  type: "transfer",
  name: uniqueName(),
  accountId: faker.string.uuid(),
  toAccountId: faker.string.uuid(),
  ...change,
});

/** Una plantilla como la devuelve la API: sin monto, sin fecha y sin usar. */
export const buildTemplate = (change: Partial<Template> = {}): Template => ({
  id: faker.string.uuid(),
  type: "expense",
  name: uniqueName(),
  cents: null,
  accountId: faker.string.uuid(),
  toAccountId: null,
  categoryId: faker.string.uuid(),
  note: "",
  pinned: false,
  lastUsedAt: null,
  repeatMonths: null,
  anchorDay: null,
  nextDate: null,
  ...change,
});
