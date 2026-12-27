import { minimumPaymentError } from "contract";
import { keypadCents } from "@/shared/utils/keypad";

/** El pago mínimo tal como se tecleó. Es opcional: vacío o en ceros es que no hay. */
export const minimumCentsOf = (text: string): number | null => keypadCents(text) || null;

/** Por qué no puede ser ese el pago mínimo. `bankCents` es `null` si aún no se sabe lo que pide el banco. */
export const minimumError = (text: string, bankCents: number | null): string | null =>
  bankCents === null ? null : minimumPaymentError(minimumCentsOf(text), bankCents);
