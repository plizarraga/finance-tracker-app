import type { Account } from "contract";
import { Banknote, CreditCard, Landmark, type LucideIcon, Ticket, TrendingUp } from "lucide-react";
import { KIND_LABELS } from "./account-kinds.ts";

const ICONS: Record<Account["kind"], LucideIcon> = {
  checking: Landmark,
  cash: Banknote,
  credit: CreditCard,
  voucher: Ticket,
  investment: TrendingUp,
};

/**
 * Su icono y qué es, en pocas palabras. El tipo se dice siempre: si no, una cuenta de banco y una
 * inversión que dan rendimientos se verían iguales.
 */
export function accountLook({ kind, earnsYield }: Account): { icon: LucideIcon; detail: string } {
  const icon = ICONS[kind];
  if (!earnsYield) return { icon, detail: KIND_LABELS[kind] };
  // «Cuenta de banco» no deja lugar: en un teléfono, junto a un saldo de millones, se cortaría.
  const shortLabel = kind === "checking" ? "Banco" : KIND_LABELS[kind];
  return { icon, detail: `${shortLabel} · Da rendimientos` };
}
