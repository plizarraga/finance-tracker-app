import type { Account } from "contract";

/** Los tipos de cuenta, como se dicen y en el orden en que se ofrecen. */
export const KIND_LABELS: Record<Account["kind"], string> = {
  checking: "Cuenta de banco",
  cash: "Efectivo",
  credit: "Tarjeta de crédito",
  voucher: "Vales",
  investment: "Inversión",
};
