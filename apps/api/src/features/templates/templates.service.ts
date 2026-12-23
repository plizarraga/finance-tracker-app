import type { D1Database } from "@cloudflare/workers-types";
import type { NewTemplate, SkippedTemplate, Template, TemplateInput } from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import { changedMeanwhile, sameAccount } from "../movements/movement-errors.ts";
import { referenceRejection } from "../movements/movement-references.ts";
import { templateNotFound } from "./template-errors.ts";
import {
  advanceTemplate,
  insertTemplate,
  type TemplateContent,
  updateTemplate,
} from "./templates.repository.ts";

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createTemplate(
  db: D1Database,
  userId: string,
  { id = crypto.randomUUID(), restore = false, lastUsedAt, ...input }: NewTemplate,
): Promise<{ created: boolean; template: Template }> {
  const content = toContent(input);
  const { anchorDay = null } = input;
  const { written, current } = await insertTemplate(db, userId, id, content, anchorDay, {
    restore,
    lastUsedAt: lastUsedAt ?? null,
  });
  if (!current) {
    throw (await referenceRejection(db, userId, content, { restore })) ?? changedMeanwhile();
  }
  const isSame =
    hasContent(current, content) && current.anchorDay === (anchorDay ?? current.anchorDay);
  if (!written && !isSame) throw idAlreadyUsed();
  return { created: written, template: current };
}

export async function editTemplate(
  db: D1Database,
  userId: string,
  id: string,
  input: TemplateInput,
): Promise<Template> {
  const content = toContent(input);
  const { written, current } = await updateTemplate(
    db,
    userId,
    id,
    content,
    input.anchorDay ?? null,
  );
  if (!current) throw templateNotFound();
  if (!written) {
    throw (await referenceRejection(db, userId, content, { current })) ?? changedMeanwhile();
  }
  return current;
}

/** Si `dueDate` ya no es la siguiente, la devuelve como está: dos toques no saltan dos fechas. */
export async function skipTemplate(
  db: D1Database,
  userId: string,
  id: string,
  dueDate: string,
): Promise<SkippedTemplate> {
  const { written, current } = await advanceTemplate(db, userId, id, dueDate);
  if (!current) throw templateNotFound();
  return { skipped: written, template: current };
}

/** Pone en `null` las referencias que el tipo no usa. */
function toContent(input: TemplateInput): TemplateContent {
  const { type, name, cents, accountId, note, pinned, repeatMonths, nextDate } = input;
  const toAccountId = input.type === "transfer" ? input.toAccountId : null;
  const categoryId = input.type === "transfer" ? null : input.categoryId;
  if (toAccountId === accountId) throw sameAccount();
  const references = { accountId, toAccountId, categoryId };
  return { type, name, cents, ...references, note, pinned, repeatMonths, nextDate };
}

const hasContent = (template: Template, content: TemplateContent) =>
  (Object.keys(content) as (keyof TemplateContent)[]).every(
    (key) => template[key] === content[key],
  );
