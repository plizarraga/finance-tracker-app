import { ACCOUNTS_PATH } from "@/features/accounts/account-paths";

export const cardPath = (id: string) => `${ACCOUNTS_PATH}/tarjetas/${id}`;
/** Capturar lo que pide el banco. */
export const cardStatementPath = (id: string) => `${cardPath(id)}/corte`;
/** Las compras que seguían en proceso el día del corte. */
export const cardPurchasesPath = (id: string) => `${cardPath(id)}/en-proceso`;
export const cardPaymentPath = (id: string) => `${cardPath(id)}/pago`;
export const cardLimitPath = (id: string) => `${cardPath(id)}/limite`;
