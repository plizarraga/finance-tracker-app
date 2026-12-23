import type { AppType } from "api";
import type { ApiErrorBody } from "contract";
import { hc } from "hono/client";

// `fetch` se busca en cada llamada, no al cargar el módulo.
export const api = hc<AppType>(window.location.origin, {
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}).api.v1;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, { error }: ApiErrorBody) {
    super(error.message);
    this.name = "ApiError";
    this.status = status;
    this.code = error.code;
  }
}

const UNEXPECTED: ApiErrorBody = {
  error: { code: "unexpected_response", message: "Algo falló. Vuelve a intentar." },
};

function isErrorBody(body: unknown): body is ApiErrorBody {
  const error = (body as Partial<ApiErrorBody> | null)?.error;
  return typeof error?.code === "string" && typeof error.message === "string";
}

/** Espera la respuesta y, si no salió bien, lanza un `ApiError` con el mensaje para la persona. */
export async function send<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(
  request: Promise<R>,
): Promise<Exclude<R, { ok: false }>> {
  const res = await request;
  if (res.ok) return res as Exclude<R, { ok: false }>;
  const body = await res.json().catch(() => null);
  throw new ApiError(res.status, isErrorBody(body) ? body : UNEXPECTED);
}

/** `fetch` solo lanza cuando la petición no llegó al servidor. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "No hay conexión. Revisa tu internet y vuelve a intentar.";
}
