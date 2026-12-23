import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type Category,
  formatCents,
  type Movement,
  MOVEMENT_TYPE_LABELS,
  type Template,
} from "contract";
import { findAccounts } from "../accounts/accounts.repository.ts";
import { findCategories } from "../categories/categories.repository.ts";

/** «1234.50»: igual que como se recibe, sin comas. */
export const toPesos = (cents: number): string => formatCents(cents).replaceAll(",", "");

/** «$1,234.50», para las frases. */
export const inWords = (cents: number): string => formatCents(cents).replace(/^(-?)/, "$1$");

export type Catalog = { accounts: Account[]; categories: Category[] };

/** Para decir los nombres junto a los ids. */
export async function readCatalog(db: D1Database, userId: string): Promise<Catalog> {
  const [accounts, categories] = await Promise.all([
    findAccounts(db, userId),
    findCategories(db, userId),
  ]);
  return { accounts, categories };
}

export const nameIn = (list: { id: string; name: string }[], id: string | null) =>
  list.find((item) => item.id === id)?.name;

/** Las cuentas y la categoría, con su nombre. Lo que no lleva no aparece. */
export const viewReferences = (
  { accounts, categories }: Catalog,
  {
    accountId,
    toAccountId,
    categoryId,
  }: Pick<Movement, "accountId" | "toAccountId" | "categoryId">,
) => ({
  account_id: accountId,
  account: nameIn(accounts, accountId),
  ...(toAccountId && { to_account_id: toAccountId, to_account: nameIn(accounts, toAccountId) }),
  ...(categoryId && { category_id: categoryId, category: nameIn(categories, categoryId) }),
});

/** Los campos de un movimiento que se muestran, también si viene del historial. */
type ShownMovement = Pick<
  Movement,
  "type" | "date" | "cents" | "accountId" | "toAccountId" | "categoryId" | "name" | "note"
>;

export const viewMovement = (catalog: Catalog, id: string, movement: ShownMovement) => ({
  id,
  type: movement.type,
  date: movement.date,
  name: movement.name,
  amount: toPesos(movement.cents),
  ...viewReferences(catalog, movement),
  ...(movement.note && { note: movement.note }),
});

/** Un movimiento puede no tener nombre: se dice por su categoría o su tipo. */
export const titleOf = ({ categories }: Catalog, { name, categoryId, type }: ShownMovement) =>
  name || nameIn(categories, categoryId) || MOVEMENT_TYPE_LABELS[type];

export const viewTemplate = (catalog: Catalog, template: Template) => ({
  id: template.id,
  type: template.type,
  name: template.name,
  /** `null` si se pregunta cada vez. */
  amount: template.cents === null ? null : toPesos(template.cents),
  ...viewReferences(catalog, template),
  ...(template.note && { note: template.note }),
  ...(template.nextDate && {
    next_date: template.nextDate,
    repeat_months: template.repeatMonths,
  }),
});
