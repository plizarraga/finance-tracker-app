/** La respuesta de error que se espera, para `toMatchObject`. */
export const failsWith = (status: number, code: string) => ({ status, body: { error: { code } } });
