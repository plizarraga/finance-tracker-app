import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "contract";
import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../../core/config/env.ts";
import { describeError, withoutQuery } from "../../core/errors/describe-error.ts";
import * as schema from "../../core/database/schema.ts";
import { withAuditedPasskeys } from "../passkeys/passkeys-adapter.ts";
import { hasPasskey } from "../passkeys/passkeys.repository.ts";
import { ACCOUNT_LIMIT, tryConsumeAttempt } from "./attempt-limit.ts";

export const AUTH_PATH = "/api/v1/auth";

const SIGN_IN_PATH = "/sign-in/email";
const IP_LIMIT = { window: 60, max: 5 };
const DAY = 24 * 60 * 60;

/** Las rutas del plugin que se usan. La API no expone las demás. */
export const PASSKEY_PATHS = {
  creationOptions: "/passkey/generate-register-options",
  create: "/passkey/verify-registration",
  signInOptions: "/passkey/generate-authenticate-options",
  signIn: "/passkey/verify-authentication",
};

const LIMITED_PATHS = [SIGN_IN_PATH, "/change-password", ...Object.values(PASSKEY_PATHS)];

/** `origin` es el de la petición: así sirve igual en local, staging y producción sin configurarlo. */
export function createAuth(env: Env, origin: string) {
  if ((env.BETTER_AUTH_SECRET ?? "").length < 32) {
    throw new Error("BETTER_AUTH_SECRET falta o tiene menos de 32 caracteres");
  }
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: origin,
    basePath: AUTH_PATH,
    database: withAuditedPasskeys(
      env.DB,
      drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema }),
    ),
    plugins: [
      passkey({
        // Una passkey solo sirve en el sitio donde se creó: cada ambiente tiene las suyas.
        rpID: new URL(origin).hostname,
        rpName: "Finanzas",
        origin,
        // Con `required` el plugin también lo comprueba al recibir la respuesta. `residentKey` hace que la guarde
        // con la cuenta: se entra sin escribir el correo.
        authenticatorSelection: { userVerification: "required", residentKey: "required" },
      }),
    ],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    // App personal en el teléfono: la sesión dura 90 días y cada día de uso la vuelve a extender.
    // `freshAge` cuenta desde que se entró, sin extenderse: crear una passkey pide haberlo hecho hace menos de un día.
    session: { expiresIn: 90 * DAY, updateAge: DAY, freshAge: DAY },
    advanced: {
      useSecureCookies: env.ENVIRONMENT !== "local",
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: Object.fromEntries(LIMITED_PATHS.map((path) => [path, IP_LIMIT])),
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
    databaseHooks: {
      session: {
        create: {
          // Con una passkey, la contraseña sola no abre la app (ADR 0015). Corre después de comprobarla, así que solo lo sabe
          // quien la conoce, y antes de guardar la sesión. Cambiar la contraseña y entrar con passkey también crean una sesión,
          // pero desde otra ruta.
          before: async ({ userId }, ctx) => {
            if (ctx?.path !== SIGN_IN_PATH || !(await hasPasskey(env.DB, userId))) return;
            throw new APIError("FORBIDDEN", { code: "PASSKEY_REQUIRED" });
          },
        },
      },
    },
    // Un error inesperado sube a `handleError`. Si no, Better Auth lo escribe completo en la consola, con los parámetros
    // de la consulta y sin pasar por `logger`.
    onAPIError: { throw: true },
    logger: {
      // A veces el mensaje es el error, o el texto del error.
      log: (level, ...details: unknown[]) => {
        const known = details.filter((one) => typeof one === "string" || one instanceof Error);
        console[level](
          ...known.map((one) => (typeof one === "string" ? withoutQuery(one) : describeError(one))),
        );
      },
    },
    telemetry: { enabled: false },
  });
}
