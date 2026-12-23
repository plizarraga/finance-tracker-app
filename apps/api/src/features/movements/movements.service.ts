import type { D1Database } from "@cloudflare/workers-types";
import { latestMovementDate, type Movement, type MovementInput, type NewMovement } from "contract";
import { idAlreadyUsed } from "../../core/errors/api-error.ts";
import { accountNotFound } from "../accounts/account-errors.ts";
import { findAccounts } from "../accounts/accounts.repository.ts";
import { categoryNotFound } from "../categories/category-errors.ts";
import { findCategories } from "../categories/categories.repository.ts";
import {
  accountArchived,
  categoryArchived,
  categoryKindMismatch,
  changedMeanwhile,
  dateBeforeOpening,
  dateInFuture,
  movementNotFound,
  movementReadOnly,
  sameAccount,
} from "./movement-errors.ts";
import {
  deleteMovement,
  insertMovement,
  type MovementContent,
  updateMovement,
} from "./movements.repository.ts";

/** `created` es `false` si ya existía con el mismo `id` y el mismo contenido. */
export async function createMovement(
  db: D1Database,
  userId: string,
  { id = crypto.randomUUID(), ...input }: NewMovement,
): Promise<{ created: boolean; movement: Movement }> {
  const content = toContent(input);
  const { written, current } = await insertMovement(db, userId, id, content);
  if (!current) throw await rejectionOf(db, userId, content);
  if (!written && !hasContent(current, content)) throw idAlreadyUsed();
  return { created: written, movement: current };
}

export async function editMovement(
  db: D1Database,
  userId: string,
  id: string,
  input: MovementInput,
): Promise<Movement> {
  const content = toContent(input);
  const { written, current } = await updateMovement(db, userId, id, content);
  if (!current) throw movementNotFound();
  if (!written) throw await rejectionOf(db, userId, content, current);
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

const accountsOf = ({ accountId, toAccountId }: MovementContent) =>
  toAccountId ? [accountId, toAccountId] : [accountId];

async function readOnlyReason(db: D1Database, userId: string, movement: Movement) {
  const ids = accountsOf(movement);
  const closed = (await findAccounts(db, userId)).find(
    (account) => ids.includes(account.id) && account.openingDate > movement.date,
  );
  return closed && movementReadOnly(closed);
}

/** La base ya rechazó el movimiento; aquí solo se averigua qué decirle a la persona. */
async function rejectionOf(
  db: D1Database,
  userId: string,
  content: MovementContent,
  current?: Movement,
): Promise<Error> {
  const readOnly = current && (await readOnlyReason(db, userId, current));
  if (readOnly) return readOnly;

  const accounts = await findAccounts(db, userId);
  const kept = current ? accountsOf(current) : [];
  for (const id of accountsOf(content)) {
    const account = accounts.find((a) => a.id === id);
    if (!account) return accountNotFound();
    if (account.archived && !kept.includes(id)) return accountArchived(account);
    if (account.openingDate > content.date) return dateBeforeOpening(account);
  }
  if (content.categoryId) {
    const categories = await findCategories(db, userId);
    const category = categories.find((c) => c.id === content.categoryId);
    if (!category) return categoryNotFound();
    if (category.kind !== content.type) return categoryKindMismatch(category);
    if (category.archived && current?.categoryId !== category.id) return categoryArchived(category);
  }
  return changedMeanwhile();
}
