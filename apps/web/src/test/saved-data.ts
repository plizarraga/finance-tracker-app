import { SAVED_DATA_KEY } from "@/app/saved-data";

/** Deja en el teléfono datos guardados, sin cuentas ni plantillas: la app se pinta sin esperar la sesión. */
export const saveEmptyData = () =>
  localStorage.setItem(
    SAVED_DATA_KEY,
    JSON.stringify({ version: 2, accounts: [], categories: [], templates: [] }),
  );
