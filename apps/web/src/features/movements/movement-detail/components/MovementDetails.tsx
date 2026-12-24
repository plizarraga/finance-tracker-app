import { type Movement, MOVEMENT_TYPE_LABELS } from "contract";
import { fullDate } from "@/shared/utils/dates";
import { Card } from "@/shared/components/Card";
import type { Names } from "../../utils/describe-movement.ts";
import { signedMoney } from "../../utils/signed-money.ts";

type Props = { movement: Movement; names: Names; reason: string; today: string };

/** Uno que no se puede cambiar: lo mismo que el formulario, solo para leer, y por qué. */
export function MovementDetails({ movement, names, reason, today }: Props) {
  const { type, categoryId, accountId, toAccountId, date, note, name } = movement;
  const rows = [
    ["Tipo", MOVEMENT_TYPE_LABELS[type]],
    ["Nombre", name],
    ["Monto", signedMoney(movement)],
    ["Categoría", categoryId && names.get(categoryId)],
    [toAccountId ? "Sale de" : "Cuenta", names.get(accountId)],
    ["A dónde va", toAccountId && names.get(toAccountId)],
    ["Fecha", fullDate(date, today)],
    ["Nota", note],
  ].filter(([, value]) => value);
  return (
    <>
      <Card as="dl" className="mt-5 lg:mt-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-16 items-center justify-between gap-4 py-2">
            <dt className="shrink-0 text-secondary-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </Card>
      <p className="mt-4 px-2 text-[15px] text-muted-foreground">{reason}</p>
    </>
  );
}
