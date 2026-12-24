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
  429: ["too_many_attempts", "Demasiados intentos. Espera un minuto y vuelve a intentar."],
};

const FALLBACK = ["internal_error", "Algo falló de nuestro lado. Vuelve a intentar."] as const;

/**
 * Todos los errores de la API salen de aquí, con la misma forma. Cada dominio define en su carpeta los
 * que dicen algo más preciso que su estado y los pasa en `error`; lo que falte sale del estado.
 */
export function errorBody(
  status: number,
  error: Partial<ApiErrorBody["error"]> = {},
): ApiErrorBody {
  const [code, message] = DEFAULTS[status] ?? FALLBACK;
  return { error: { code: error.code ?? code, message: error.message ?? message } };
}

/**
 * Un error que la persona puede causar. Lo lanzan los servicios, que no conocen la petición, y
 * `handleError` lo responde con `errorBody`. El código y el mensaje los pone cada dominio.
 */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** Un alta repetida con el mismo `id` y otro contenido. Vale para cualquier dominio. */
export const idAlreadyUsed = () =>
  new ApiError(409, "id_already_used", "Ese registro ya se guardó con otros datos.");

/** Algo cambió entre el intento y la revisión de por qué no se guardó. Vale para cualquier dominio. */
export const changedMeanwhile = () =>
  new ApiError(409, "changed_meanwhile", "Algo cambió mientras se guardaba. Vuelve a intentar.");

export function handleNotFound(c: Context): Response {
  return c.json(errorBody(404), 404);
}

export function handleError(error: Error, c: Context): Response {
  if (error instanceof ApiError) {
    const { status, code, message } = error;
    return c.json(errorBody(status, { code, message }), status);
  }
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
