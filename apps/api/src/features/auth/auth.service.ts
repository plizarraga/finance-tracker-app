import { errorBody } from "../../core/errors/api-error.ts";
import type { Env } from "../../core/config/env.ts";
import { ATTEMPT_LIMIT, resetAttempts, tryConsumeAttempt } from "./attempt-limit.ts";
import { AUTH_PATH, createAuth } from "./auth.ts";

type Credentials = { email: string; password: string };
type PasswordChange = { currentPassword: string; newPassword: string };

export async function signIn(env: Env, request: Request, credentials: Credentials) {
  if (!(await tryConsumeAttempt(env.DB, credentials.email))) return tooManyAttempts();
  const res = await callBetterAuth(env, request, "/sign-in/email", credentials);
  if (res.ok) await resetAttempts(env.DB, credentials.email);
  return res.status === 401 ? toError(res, "invalid_credentials") : res;
}

export const signOut = (env: Env, request: Request) =>
  callBetterAuth(env, request, "/sign-out", {});

export const changePassword = (env: Env, request: Request, change: PasswordChange) =>
  callBetterAuth(env, request, "/change-password", { ...change, revokeOtherSessions: true });

/**
 * Pasa la petición por el manejador de Better Auth, no por `auth.api`: solo el manejador aplica el
 * límite por IP. Su respuesta se traduce a la forma de esta API y se queda sin cuerpo cuando sale
 * bien, porque Better Auth incluye ahí el token de la sesión.
 */
async function callBetterAuth(env: Env, request: Request, path: string, body: object) {
  const { origin } = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const res = await createAuth(env, origin).handler(
    new Request(`${origin}${AUTH_PATH}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
  if (!res.ok) return toError(res, await errorCode(res));
  return new Response(null, { status: 204, headers: cookiesOf(res) });
}

async function errorCode(res: Response): Promise<string | undefined> {
  const body = (await res.json().catch(() => null)) as { code?: string } | null;
  return body?.code?.toLowerCase();
}

function toError(res: Response, code?: string): Response {
  const headers = cookiesOf(res);
  const retryAfter = res.headers.get("x-retry-after") ?? res.headers.get("retry-after");
  if (retryAfter) headers.set("retry-after", retryAfter);
  return Response.json(errorBody(res.status, code), { status: res.status, headers });
}

function tooManyAttempts(): Response {
  const headers = { "retry-after": String(ATTEMPT_LIMIT.window) };
  return Response.json(errorBody(429), { status: 429, headers });
}

function cookiesOf(res: Response): Headers {
  const headers = new Headers();
  for (const cookie of res.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return headers;
}
