import type { ApiErrorBody } from "contract";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

const DEFAULTS: Record<number, [code: string, message: string]> = {
  400: ["invalid_request", "La petición no es válida."],
  401: ["unauthorized", "Inicia sesión para continuar."],
  403: ["forbidden", "No tienes permiso para hacer esto."],
  404: ["not_found", "No existe lo que buscas."],
  413: ["payload_too_large", "La petición es demasiado grande."],
  429: ["too_many_attempts", "Demasiados intentos. Espera un minuto y vuelve a probar."],
};

/** Códigos que dicen algo más preciso que su estado. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: "El correo o la contraseña no son correctos.",
  invalid_password: "La contraseña actual no es correcta.",
};

const FALLBACK = ["internal_error", "Algo falló de nuestro lado. Vuelve a intentar."] as const;

/** Todos los errores de la API salen de aquí, con la misma forma. */
export function errorBody(status: number, code?: string): ApiErrorBody {
  const [defaultCode, message] = DEFAULTS[status] ?? FALLBACK;
  if (!code) return { error: { code: defaultCode, message } };
  return { error: { code, message: MESSAGES[code] ?? message } };
}

export function handleNotFound(c: Context): Response {
  return c.json(errorBody(404), 404);
}

export function handleError(error: Error, c: Context): Response {
  if (error instanceof HTTPException) {
    return c.json(errorBody(error.status), error.status as ContentfulStatusCode);
  }
  // Solo nombre y mensaje: los errores de la base pueden traer datos en otros campos.
  console.error("Error sin atrapar", {
    path: c.req.path,
    name: error.name,
    message: error.message,
  });
  return c.json(errorBody(500), 500);
}
