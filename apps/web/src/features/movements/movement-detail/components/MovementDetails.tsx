import { type Movement, MOVEMENT_TYPE_LABELS } from "contract";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import type { Names } from "../../utils/describe-movement.ts";

type Props = { movement: Movement; names: Names; reason: string; today: string };

/** Uno que no se puede cambiar: lo mismo que el formulario, solo para leer, y por qué. */
export function MovementDetails({ movement, names, reason, today }: Props) {
  const { type, cents, categoryId, accountId, toAccountId, date, note, name } = movement;
  const rows = [
    ["Tipo", MOVEMENT_TYPE_LABELS[type]],
    ["Nombre", name],
    ["Monto", formatMoney(cents)],
    ["Categoría", categoryId && names.get(categoryId)],
    [toAccountId ? "Sale de" : "Cuenta", names.get(accountId)],
    ["A dónde va", toAccountId && names.get(toAccountId)],
    ["Fecha", fullDate(date, today)],
    ["Nota", note],
  ].filter(([, value]) => value);
  return (
    <>
      <dl className="mt-5">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex min-h-16 items-center justify-between gap-4 border-b py-2"
          >
            <dt className="shrink-0 text-secondary-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[15px] text-muted-foreground">{reason}</p>
    </>
  );
}
