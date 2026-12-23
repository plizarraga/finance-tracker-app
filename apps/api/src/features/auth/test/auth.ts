import { exports } from "cloudflare:workers";
import type { PasswordChange } from "contract";
import { buildCreateUserSql } from "../../../../scripts/user-sql.ts";
import { runSql } from "../../../test/run-sql.ts";

export const ORIGIN = "http://app.test";
export const USER = {
  email: "prueba@example.com",
  name: "Prueba",
  password: "una-clave-de-prueba",
};

/** Da de alta a `USER`: la API no tiene registro. */
export const createUser = async () => runSql(await buildCreateUserSql(USER));

type Options = { ip?: string; origin?: string | null; cookie?: string };

/** Llama al Worker completo, para que pase por sus límites y revise el origen. */
export function send(method: string, path: string, body?: unknown, options: Options = {}) {
  const { ip = "203.0.113.1", origin = ORIGIN, cookie } = options;
  const headers = new Headers({ "cf-connecting-ip": ip });
  if (origin) headers.set("origin", origin);
  if (cookie) headers.set("cookie", cookie);
  if (body) headers.set("content-type", "application/json");
  return exports.default.fetch(
    new Request(`${ORIGIN}/api/v1${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
}

/** Intenta entrar con los datos de `USER`, salvo lo que se cambie. */
export const signIn = (
  change: Partial<Pick<typeof USER, "email" | "password">> = {},
  options?: Options,
) => {
  const { email, password } = { ...USER, ...change };
  return send("POST", "/auth/sign-in/email", { email, password }, options);
};

export const cookieFrom = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** Abre una sesión y devuelve su cookie. */
export async function openSession() {
  const res = await signIn();
  if (res.status !== 204) throw new Error(`No se abrió la sesión de prueba: ${res.status}`);
  return cookieFrom(res);
}

export const getSession = (cookie: string) => send("GET", "/session", undefined, { cookie });
export const signOut = (options: Options) => send("POST", "/auth/sign-out", undefined, options);
export const changePassword = (body: PasswordChange, cookie: string) =>
  send("POST", "/auth/change-password", body, { cookie });
