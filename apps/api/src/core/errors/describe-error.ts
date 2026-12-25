type ErrorDescription = { name: string; message: string; cause?: ErrorDescription };

/** El mensaje de una consulta de Drizzle que falló trae sus parámetros: un token, un correo, el id de una credencial. */
export const withoutQuery = (text: string) => text.replace(/Failed query:[^]*/, "Failed query");

/** Lo que se registra de un error: nombre y mensaje, los suyos y los de su causa. El objeto completo puede traer datos. */
export function describeError({ name, message, cause }: Error): ErrorDescription {
  return {
    name,
    message: withoutQuery(message),
    ...(cause instanceof Error && { cause: describeError(cause) }),
  };
}
