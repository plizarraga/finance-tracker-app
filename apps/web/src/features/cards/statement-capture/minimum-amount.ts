import { formatMoney } from "@/shared/utils/money";
import { keypadCents } from "@/shared/utils/keypad";

/** El pago mínimo tal como se tecleó. Es opcional: vacío o en ceros es que no hay. */
export const minimumCentsOf = (text: string): number | null => keypadCents(text) || null;

/** Por qué no puede ser ese el pago mínimo. `bankCents` es `null` si aún no se sabe lo que pide el banco. */
export function minimumError(text: string, bankCents: number | null): string | undefined {
  if (bankCents === null || keypadCents(text) <= bankCents) return undefined;
  return `El pago mínimo no puede pasar de lo que pide el banco: ${formatMoney(bankCents)}.`;
}
