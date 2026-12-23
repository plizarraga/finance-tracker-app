import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "contract";
import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../../core/config/env.ts";
import * as schema from "../../core/database/schema.ts";
import { ACCOUNT_LIMIT, tryConsumeAttempt } from "./attempt-limit.ts";

export const AUTH_PATH = "/api/v1/auth";

const SIGN_IN_PATH = "/sign-in/email";
const IP_LIMIT = { window: 60, max: 5 };
const DAY = 24 * 60 * 60;

/** `origin` es el de la petición: así sirve igual en local, staging y producción sin configurarlo. */
export function createAuth(env: Env, origin: string) {
  if ((env.BETTER_AUTH_SECRET ?? "").length < 32) {
    throw new Error("BETTER_AUTH_SECRET falta o tiene menos de 32 caracteres");
  }
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: origin,
    basePath: AUTH_PATH,
    database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    // App personal en el teléfono: la sesión dura 90 días y cada día de uso la vuelve a extender.
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    advanced: {
      useSecureCookies: env.ENVIRONMENT !== "local",
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { [SIGN_IN_PATH]: IP_LIMIT, "/change-password": IP_LIMIT },
    },
    hooks: {
      // Corre después del límite por IP y antes de comprobar la contraseña: una petición que ya frenó
      // la IP no gasta los intentos de la cuenta ni escribe en la base.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== SIGN_IN_PATH) return;
        if (await tryConsumeAttempt(env.DB, ctx.body.email)) return;
        const headers = { "retry-after": String(ACCOUNT_LIMIT.window) };
        throw new APIError("TOO_MANY_REQUESTS", undefined, headers);
      }),
    },
    telemetry: { enabled: false },
  });
}
