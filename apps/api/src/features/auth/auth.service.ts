import type { Credentials, PasswordChange } from "contract";
import type { Env } from "../../core/config/env.ts";
import { resetAttempts } from "./attempt-limit.ts";
import { callBetterAuth, toError } from "./better-auth-handler.ts";

export async function signIn(env: Env, request: Request, credentials: Credentials) {
  const res = await callBetterAuth(env, request, "/sign-in/email", credentials);
  // Si la cuenta pide passkey no se ponen en cero: la contraseña no abrió nada.
  if (res.ok) await resetAttempts(env.DB, credentials.email);
  return res.status === 401 ? toError(res, "invalid_credentials") : res;
}

export const signOut = (env: Env, request: Request) =>
  callBetterAuth(env, request, "/sign-out", {});

export const changePassword = (env: Env, request: Request, change: PasswordChange) =>
  callBetterAuth(env, request, "/change-password", { ...change, revokeOtherSessions: true });
