import { type Movement, MOVEMENT_TYPE_LABELS } from "contract";

/** Nombre de cada cuenta y categoría por su `id`. */
export type Names = ReadonlyMap<string, string>;

type Named = { id: string; name: string };

export const namesOf = (accounts: Named[], categories: Named[]): Names =>
  new Map([...accounts, ...categories].map(({ id, name }) => [id, name]));

/** Lo que se lee en la fila de un movimiento: qué fue y en qué cuenta. */
export function describeMovement(
  movement: Movement,
  names: Names,
): { title: string; place: string } {
  const nameOf = (id: string | null) => (id && names.get(id)) || "";
  return {
    title: movement.name || nameOf(movement.categoryId) || MOVEMENT_TYPE_LABELS[movement.type],
    place: [nameOf(movement.accountId), nameOf(movement.toAccountId)].filter(Boolean).join(" a "),
  };
}
