/** Forma única de los errores de la API. `code` es estable y para el código; `message`, para la persona. */
export type ApiErrorBody = { error: { code: string; message: string } };
