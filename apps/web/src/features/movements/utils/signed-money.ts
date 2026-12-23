import type { Movement } from "contract";
import { formatMoney } from "@/shared/utils/money";

/** El monto con el signo de su tipo: el gasto resta, el ingreso suma y la transferencia no cambia lo que se tiene. */
export function signedMoney(
  { type, cents }: Pick<Movement, "type" | "cents">,
  format: (cents: number) => string = formatMoney,
): string {
  if (type === "expense") return format(-cents);
  const isAdded = type === "income" || (type === "adjustment" && cents > 0);
  return isAdded ? `+${format(cents)}` : format(cents);
}
