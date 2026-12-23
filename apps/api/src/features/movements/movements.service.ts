import type { D1Database } from "@cloudflare/workers-types";
import { latestMovementDate, type Movement, type MovementInput, type NewMovement } from "contract";
import { changedMeanwhile, idAlreadyUsed } from "../../core/errors/api-error.ts";
import { findAccounts } from "../accounts/accounts.repository.ts";
import type { AssistantRequest } from "../assistants/assistant-changes.ts";
import { closedMonthRejection } from "../closings/closed-months.ts";
import { templateAlreadyRecorded } from "../templates/template-errors.ts";
import {
  dateInFuture,
  movementNotFound,
  movementReadOnly,
  sameAccount,
} from "./movement-errors.ts";
import { accountsOf, referenceRejection } from "./movement-references.ts";
import {
  type AssistantEdit,
  deleteMovement,
  insertMovement,
  isTemplateDateRecorded,
  type MovementContent,
  type TemplateUse,
  updateMovement,
} from "./movements.repository.ts";

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createMovement(
  db: D1Database,
  userId: string,
  { id = crypto.randomUUID(), restore = false, ...input }: NewMovement,
  request?: AssistantRequest,
): Promise<{ created: boolean; movement: Movement }> {
  const content = toContent(input);
  const use = toTemplateUse(input);
  const statementDate = ("statementDate" in input && input.statementDate) || null;
  const restored = { restore, statementDate };
  const { written, current } = await insertMovement(
    db,
    userId,
    id,
    content,
    use,
    restored,
    request,
  );
  if (!current) {
    if (await isTemplateDateRecorded(db, userId, use)) throw templateAlreadyRecorded();
    throw await rejectionOf(db, userId, content, { restore });
  }
  if (!written && !(hasContent(current, content) && hasTemplateUse(current, use))) {
    throw idAlreadyUsed();
  }
  return { created: written, movement: current };
}

export async function editMovement(
  db: D1Database,
  userId: string,
  id: string,
  input: MovementInput,
  request?: AssistantEdit,
): Promise<Movement> {
  const content = toContent(input);
  const { written, current } = await updateMovement(db, userId, id, content, request);
  if (!current) throw movementNotFound();
  if (!written) throw await rejectionOf(db, userId, content, { current });
  return current;
}

/** Borrar lo que ya no existe no es error. */
export async function removeMovement(db: D1Database, userId: string, id: string): Promise<void> {
  const current = await deleteMovement(db, userId, id);
  if (current) throw (await readOnlyReason(db, userId, current)) ?? changedMeanwhile();
}

/** Pone en `null` las referencias que el tipo no usa y revisa lo que no depende de la base. */
function toContent(input: MovementInput): MovementContent {
  const { type, date, cents, accountId, name, note } = input;
  const toAccountId = input.type === "transfer" ? input.toAccountId : null;
  const categoryId = "categoryId" in input ? input.categoryId : null;
  if (toAccountId === accountId) throw sameAccount();
  if (date > latestMovementDate(new Date())) throw dateInFuture();
  return { type, date, cents, accountId, toAccountId, categoryId, name, note };
}

const hasContent = (movement: Movement, content: MovementContent) =>
  (Object.keys(content) as (keyof MovementContent)[]).every(
    (key) => movement[key] === content[key],
  );

const toTemplateUse = ({
  templateId = null,
  templateDueDate = null,
}: MovementInput & Partial<TemplateUse>): TemplateUse => ({ templateId, templateDueDate });

/** Un movimiento guardado sin plantilla vale como el mismo: pudo no existir ya cuando se registró. */
const hasTemplateUse = (movement: Movement, use: TemplateUse) =>
  movement.templateId === null ||
  (movement.templateId === use.templateId && movement.templateDueDate === use.templateDueDate);

export async function readOnlyReason(db: D1Database, userId: string, movement: Movement) {
  const ids = accountsOf(movement);
  const closed = (await findAccounts(db, userId)).find(
    (account) => ids.includes(account.id) && account.openingDate > movement.date,
  );
  return closed ? movementReadOnly(closed) : closedMonthRejection(db, userId, movement.date);
}

/** La base ya rechazó el movimiento; aquí solo se averigua qué decirle a la persona. */
export async function rejectionOf(
  db: D1Database,
  userId: string,
  content: MovementContent,
  was: { current?: Movement; restore?: boolean },
): Promise<Error> {
  const readOnly = was.current && (await readOnlyReason(db, userId, was.current));
  if (readOnly) return readOnly;

  return (
    (await referenceRejection(db, userId, content, was)) ??
    (await closedMonthRejection(db, userId, content.date)) ??
    changedMeanwhile()
  );
}
