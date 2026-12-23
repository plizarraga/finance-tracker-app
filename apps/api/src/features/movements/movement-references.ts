import type { D1Database } from "@cloudflare/workers-types";
import type { Movement } from "contract";
import { accountNotFound } from "../accounts/account-errors.ts";
import { findAccounts } from "../accounts/accounts.repository.ts";
import { categoryNotFound } from "../categories/category-errors.ts";
import { findCategories } from "../categories/categories.repository.ts";
import {
  accountArchived,
  categoryArchived,
  categoryKindMismatch,
  dateBeforeOpening,
} from "./movement-errors.ts";

/*
 * A qué cuentas y categoría puede apuntar un movimiento o una plantilla. La condición va dentro de la
 * escritura; `referenceRejection` averigua después qué la frenó, y las dos deben decir lo mismo.
 */

/**
 * Condición sobre `n`, la fila nueva; `?1` es el usuario. `current` es el alias de la fila que se edita: lo
 * que ya usaba se puede conservar aunque esté archivado. `dated` pide que la cuenta ya esté abierta en
 * `n.date`. `restore` devuelve algo borrado: vale aunque lo suyo ya esté archivado.
 */
export const referencesAllowed = ({
  current,
  dated,
  restore = false,
}: {
  current?: string;
  dated: boolean;
  restore?: boolean;
}) => {
  const kept = (condition: string) => (restore ? " OR TRUE" : current ? ` OR ${condition}` : "");
  const accountIsOpen = (column: string) =>
    `EXISTS (SELECT 1 FROM accounts a
             WHERE a.user_id = ?1 AND a.id = n.${column}${dated ? " AND a.opening_date <= n.date" : ""}
               AND (a.archived_at IS NULL${kept(`a.id IN (${current}.account_id, ${current}.to_account_id)`)}))`;
  return `${accountIsOpen("account_id")}
    AND (n.to_account_id IS NULL OR ${accountIsOpen("to_account_id")})
    AND (n.category_id IS NULL OR EXISTS (
      SELECT 1 FROM categories c
      WHERE c.user_id = ?1 AND c.id = n.category_id AND c.kind = n.type
        AND (c.archived_at IS NULL${kept(`c.id = ${current}.category_id`)})))`;
};

type References = Pick<Movement, "type" | "accountId" | "toAccountId" | "categoryId">;

export const accountsOf = ({
  accountId,
  toAccountId,
}: Pick<References, "accountId" | "toAccountId">) =>
  toAccountId ? [accountId, toAccountId] : [accountId];

/** Qué decirle a la persona si la base no guardó `content` por sus cuentas o su categoría. */
export async function referenceRejection(
  db: D1Database,
  userId: string,
  content: References & { date?: string },
  { current, restore = false }: { current?: References; restore?: boolean } = {},
): Promise<Error | undefined> {
  const accounts = await findAccounts(db, userId);
  const kept = current ? accountsOf(current) : [];
  for (const id of accountsOf(content)) {
    const account = accounts.find((a) => a.id === id);
    if (!account) return accountNotFound();
    if (account.archived && !restore && !kept.includes(id)) return accountArchived(account);
    if (content.date && account.openingDate > content.date) return dateBeforeOpening(account);
  }
  if (content.categoryId) {
    const categories = await findCategories(db, userId);
    const category = categories.find((c) => c.id === content.categoryId);
    if (!category) return categoryNotFound();
    if (category.kind !== content.type) return categoryKindMismatch(category);
    if (category.archived && !restore && current?.categoryId !== category.id) {
      return categoryArchived(category);
    }
  }
  return undefined;
}
