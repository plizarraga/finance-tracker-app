import type { MovementSnapshot } from "contract";
import { MOVEMENT_TYPE_LABELS } from "contract";
import type { Names } from "@/features/movements/utils/describe-movement";
import { briefDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";

type Read = (snapshot: MovementSnapshot) => string;

/** Lo que una corrección cambió, una línea por campo: «Monto: de $800.00 a $845.00». */
export function describeChange(
  before: MovementSnapshot,
  after: MovementSnapshot,
  names: Names,
  today: string,
): string[] {
  const nameOf = (id: string | null) => (id && names.get(id)) || "ninguna";
  const dayOf = (date: string) => briefDate(date, today).toLowerCase();
  const fields: [string, Read][] = [
    ["Tipo", ({ type }) => MOVEMENT_TYPE_LABELS[type].toLowerCase()],
    ["Monto", ({ cents }) => formatMoney(cents)],
    ["Fecha", ({ date }) => dayOf(date)],
    ["Nombre", ({ name }) => (name ? `«${name}»` : "sin nombre")],
    ["Categoría", ({ categoryId }) => nameOf(categoryId)],
    ["Cuenta", ({ accountId }) => nameOf(accountId)],
    ["Cuenta de destino", ({ toAccountId }) => nameOf(toAccountId)],
    ["Corte", ({ statementDate }) => (statementDate ? dayOf(statementDate) : "ninguno")],
    ["Nota", ({ note }) => (note ? `«${note}»` : "sin nota")],
  ];
  return fields
    .map(([label, read]) => [label, read(before), read(after)] as const)
    .filter(([, from, to]) => from !== to)
    .map(([label, from, to]) => `${label}: de ${from} a ${to}`);
}
