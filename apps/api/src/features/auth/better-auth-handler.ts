import { type ApiError, errorBody } from "../../core/errors/api-error.ts";
import type { Env } from "../../core/config/env.ts";
import { authError } from "./auth-errors.ts";
import { AUTH_PATH, createAuth } from "./auth.ts";

/** Los errores de un dominio, por el código de Better Auth. Los demás se traducen aquí. */
type DomainErrors = Record<string, () => ApiError>;

/**
 * Pasa la petición por el manejador de Better Auth, no por `auth.api`: solo el manejador aplica el
 * límite por IP. Su respuesta se traduce a la forma de esta API y se queda sin cuerpo cuando sale
 * bien, porque Better Auth incluye ahí el token de la sesión.
 */
export async function callBetterAuth(
  env: Env,
  request: Request,
  path: string,
  body: object,
  errors?: DomainErrors,
) {
  const res = await handle(env, request, path, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) return translate(res, errors);
  return new Response(null, { status: 204, headers: cookiesOf(res) });
}

/** Como `callBetterAuth`, pero responde con el cuerpo. Solo para lo que no trae el token, como las opciones de WebAuthn. */
export async function readBetterAuth(
  env: Env,
  request: Request,
  path: string,
  errors?: DomainErrors,
) {
  const res = await handle(env, request, path, { method: "GET" });
  if (!res.ok) return translate(res, errors);
  return Response.json(await res.json(), { headers: cookiesOf(res) });
}

function handle(env: Env, request: Request, path: string, init: RequestInit): Promise<Response> {
  const { origin } = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return createAuth(env, origin).handler(
    new Request(`${origin}${AUTH_PATH}${path}`, { ...init, headers }),
  );
}

async function translate(res: Response, errors: DomainErrors = {}): Promise<Response> {
  const code = await errorCode(res);
  const domainError = errors[code ?? ""];
  if (domainError) throw domainError();
  return toError(res, code);
}

async function errorCode(res: Response): Promise<string | undefined> {
  const body = (await res.json().catch(() => null)) as { code?: string } | null;
  return body?.code?.toLowerCase();
}

export function toError(res: Response, code?: string): Response {
  const headers = cookiesOf(res);
  const retryAfter = res.headers.get("x-retry-after") ?? res.headers.get("retry-after");
  if (retryAfter) headers.set("retry-after", retryAfter);
  return Response.json(errorBody(res.status, authError(code)), { status: res.status, headers });
}

function cookiesOf(res: Response): Headers {
  const headers = new Headers();
  for (const cookie of res.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
}
