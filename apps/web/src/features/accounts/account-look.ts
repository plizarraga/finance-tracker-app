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

/** Su icono y qué es, en pocas palabras. Que dé rendimientos dice más que su tipo. */
export function accountLook({ kind, earnsYield }: Account): { icon: LucideIcon; detail: string } {
  return earnsYield
    ? { icon: TrendingUp, detail: "Da rendimientos" }
    : { icon: ICONS[kind], detail: KIND_LABELS[kind] };
}
