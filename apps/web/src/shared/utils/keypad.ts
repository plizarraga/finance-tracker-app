import { formatCents, parseCents } from "contract";

/** `<` borra el último carácter. */
export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "<";

const MAX_WHOLE_DIGITS = 9;

/** Lo tecleado (`"845."`) después de una tecla más. */
export function pressKey(text: string, key: Key): string {
  if (key === "<") return text.slice(0, -1);
  if (key === ".") return text.includes(".") ? text : `${text || "0"}.`;
  const isFull = text.includes(".") ? /\.\d\d$/.test(text) : text.length >= MAX_WHOLE_DIGITS;
  if (isFull) return text;
  return text === "0" ? key : text + key;
}

/** Lo mismo, de un texto escrito o pegado en un campo: lo que el teclado no admite se ignora, como la coma de los miles. */
export const keypadFrom = (text: string): string =>
  (text.match(/[0-9.]/g) ?? []).reduce((typed, key) => pressKey(typed, key as Key), "");

export const keypadCents = (text: string): number => parseCents(text.replace(/\.$/, "")) ?? 0;

/** «$1,234.5»: con los miles separados y los decimales tal como se van tecleando. */
export function keypadLabel(text: string): string {
  const [whole, decimals] = text.split(".");
  const pesos = formatCents(Number(whole) * 100).slice(0, -3);
  return `$${pesos}${decimals === undefined ? "" : `.${decimals}`}`;
}

/** Un monto que ya existe, como si se hubiera tecleado. */
export const keypadText = (cents: number | null): string =>
  cents === null ? "" : formatCents(cents).replaceAll(",", "").replace(/\.00$/, "");
