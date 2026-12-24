import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type Category,
  type Movement,
  MOVEMENT_TYPE_LABELS,
  type MovementFilters,
  toPesos,
} from "contract";
import { findAccounts } from "../accounts/accounts.repository.ts";
import { findCategories } from "../categories/categories.repository.ts";
import { findMovements } from "./movements.repository.ts";

/** Cuántos movimientos lee cada consulta: así ninguna respuesta de D1 crece con los años. */
const BATCH = 1_000;

const HEADER = [
  "Fecha",
  "Tipo",
  "Nombre",
  "Categoría",
  "Cuenta",
  "Cuenta de destino",
  "Monto",
  "Nota",
].join(",");

/** Sin esta marca, Excel lee los acentos con otra codificación. */
const BOM = "\uFEFF";

/** Lo que una hoja de cálculo ejecutaría como fórmula al abrir el archivo. */
const FORMULA = /^\s*[=+\-@]|^[\t\r]/;

/** Una celda con texto de la persona. El apóstrofo hace que la hoja la lea como texto. */
function textCell(text: string): string {
  const safe = FORMULA.test(text) ? `'${text}` : text;
  // El punto y coma también: es el separador de Excel en varios idiomas.
  return /[",;\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Igual que en la app: lo que sale resta y un ajuste conserva su signo. Una transferencia no suma ni resta. */
const signedCents = ({ type, cents }: Movement) => (type === "expense" ? -cents : cents);

const namesOf = (list: (Account | Category)[]) =>
  new Map(list.map(({ id, name }) => [id, textCell(name)]));

/**
 * Los movimientos que coinciden, como CSV, del más nuevo al más viejo. Se arma completo antes de responder: si una
 * consulta falla, la persona ve el error y no se queda con un archivo cortado que parece entero.
 */
export async function exportMovements(
  db: D1Database,
  userId: string,
  filters: MovementFilters,
): Promise<string> {
  const [accounts, categories] = await Promise.all([
    findAccounts(db, userId).then(namesOf),
    findCategories(db, userId).then(namesOf),
  ]);
  const nameIn = (names: Map<string, string>, id: string | null) => (id && names.get(id)) || "";
  const rowOf = (movement: Movement) =>
    [
      movement.date,
      MOVEMENT_TYPE_LABELS[movement.type],
      textCell(movement.name),
      nameIn(categories, movement.categoryId),
      nameIn(accounts, movement.accountId),
      nameIn(accounts, movement.toAccountId),
      toPesos(signedCents(movement)),
      textCell(movement.note),
    ].join(",");

  const rows = [HEADER];
  let cursor: string | undefined;
  do {
    const page = await findMovements(db, userId, { ...filters, cursor, limit: BATCH });
    for (const movement of page.movements) rows.push(rowOf(movement));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return `${BOM}${rows.join("\r\n")}\r\n`;
}
