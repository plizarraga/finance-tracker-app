import { type Movement, MOVEMENT_TYPE_LABELS } from "contract";

/** Nombre de cada cuenta y categoría por su `id`. */
export type Names = ReadonlyMap<string, string>;

type Named = { id: string; name: string };

export const namesOf = (accounts: Named[], categories: Named[]): Names =>
  new Map([...accounts, ...categories].map(({ id, name }) => [id, name]));

/** Lo que se necesita para describir un movimiento, o cómo era antes de que alguien lo cambiara. */
type Described = Pick<Movement, "type" | "name" | "categoryId" | "accountId" | "toAccountId">;

/** Lo que se lee en la fila de un movimiento: qué fue y, debajo, su categoría y su cuenta. */
export function describeMovement(
  movement: Described,
  names: Names,
): { title: string; detail: string } {
  const nameOf = (id: string | null) => (id && names.get(id)) || "";
  const category = nameOf(movement.categoryId);
  const accounts = [movement.accountId, movement.toAccountId].map(nameOf).filter(Boolean);
  return {
    title: movement.name || category || MOVEMENT_TYPE_LABELS[movement.type],
    // Sin nombre, la categoría ya es el título. El punto no puede quedar solo al empezar un renglón.
    detail: [movement.name && category, accounts.join(" a ")].filter(Boolean).join("\u00a0· "),
  };
}
