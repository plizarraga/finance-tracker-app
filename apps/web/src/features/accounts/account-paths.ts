import { SETTINGS_PATH } from "@/features/settings/settings-path";

export const ACCOUNTS_PATH = "/cuentas";
export const NEW_ACCOUNT_PATH = `${SETTINGS_PATH}/cuentas/nueva`;
export const accountPath = (id: string) => `${SETTINGS_PATH}/cuentas/${id}`;
