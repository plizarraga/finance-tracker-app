import type { AppType } from "api";
import type { ApiErrorBody } from "contract";
import { hc } from "hono/client";

/** Una escritura sin respuesta se da por no guardada, para poder reintentarla. */
const WRITE_TIMEOUT_MS = 15_000;

// `fetch` se busca en cada llamada, no al cargar el módulo.
export const api = hc<AppType>(window.location.origin, {
  fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    init?.method === undefined || init.method === "GET"
      ? fetch(input, init)
      : fetch(input, { ...init, signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) }),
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

/** No se sabe si el servidor lo hizo: no respondió o falló a medias. Se puede repetir igual. */
export const isUnresolved = (error: unknown): boolean =>
  !(error instanceof ApiError) || error.status >= 500;

/** Los que se arreglan solos: sin sesión, el servidor tardó o hubo demasiados intentos. */
const TEMPORARY = [401, 408, 429];

/** El servidor lo leyó y no lo acepta: repetirlo igual da lo mismo. */
export const isRejection = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.status < 500 &&
  !TEMPORARY.includes(error.status) &&
  error.code !== UNEXPECTED.error.code;

/** `fetch` solo lanza cuando no hubo respuesta del servidor. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "No hay conexión. Revisa tu internet y vuelve a intentar.";
}
