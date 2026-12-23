import { ACCOUNTS_PATH } from "@/features/accounts/account-paths";

export const CLOSING_ROUTE = `${ACCOUNTS_PATH}/cierre/:month`;
/** Qué cuenta se está cuadrando va en la dirección: al volver de registrar lo que faltaba se sigue en ella. */
export const ACCOUNT_PARAM = "cuenta";
export const closingPath = (month: string, accountId?: string) =>
  `${ACCOUNTS_PATH}/cierre/${month}${accountId ? `?${ACCOUNT_PARAM}=${accountId}` : ""}`;
