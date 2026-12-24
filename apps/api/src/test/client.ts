import { env } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { hashPassword } from "better-auth/crypto";
import { app } from "../app.ts";
import type { Env } from "../core/config/env.ts";

const ORIGIN = "http://app.test";
const PASSWORD = "una-clave-de-prueba";

// Calcularla es lento a propósito: una vez alcanza para todos los usuarios de un archivo.
let passwordHash: Promise<string> | undefined;

/** Una respuesta de error de la API. */
type Failure = { error: { code: string; message: string } };

/** Lo que se espera leer; si la API lo rechazó, trae `error`. */
type Reply<T> = { status: number; body: T & Partial<Failure> };

/**
 * Crea un usuario inventado, abre su sesión y devuelve cómo llamar a la API en su nombre. `bindings` cambia lo que
 * recibe el Worker, para probar un ambiente al que le falta algo.
 */
export async function signedInClient(
  name: string,
  db: D1Database = env.DB,
  bindings: Partial<Env> = {},
) {
  const id = crypto.randomUUID();
  const email = `${name}@example.com`;
  passwordHash ??= hashPassword(PASSWORD);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
       VALUES (?1, ?2, ?3, 1, 0, 0)`,
    ).bind(id, name, email),
    env.DB.prepare(
      `INSERT INTO account (id, user_id, account_id, provider_id, password, created_at, updated_at)
       VALUES (?1, ?1, ?1, 'credential', ?2, 0, 0)`,
    ).bind(id, await passwordHash),
  ]);

  const fetchApi = (
    method: string,
    path: string,
    body?: unknown,
    credentials: Record<string, string> = {},
  ) => {
    const headers = { origin: ORIGIN, "content-type": "application/json", ...credentials };
    const request = new Request(`${ORIGIN}/api/v1${path}`, {
      method,
      headers,
      body: body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body),
    });
    return app.request(request, undefined, { ...env, DB: db, ...bindings });
  };

  /** `T` es lo que la prueba espera leer. */
  const replyOf = async <T>(res: Response): Promise<Reply<T>> => {
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T & Partial<Failure> };
  };

  let sessions = 0;
  const openSession = async () => {
    // Cada una desde su propia dirección, para no topar con el límite de intentos por IP.
    const ip = { "cf-connecting-ip": `192.0.2.${++sessions}` };
    const signIn = await fetchApi("POST", "/auth/sign-in/email", { email, password: PASSWORD }, ip);
    if (signIn.status !== 204) throw new Error(`No se abrió la sesión de prueba: ${signIn.status}`);
    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

    /** `T` es lo que la prueba espera leer. */
    async function call<T = Failure>(
      method: string,
      path: string,
      body?: unknown,
    ): Promise<Reply<T>> {
      return replyOf<T>(await fetchApi(method, path, body, { cookie }));
    }
    return { call, cookie };
  };

  const { call, cookie } = await openSession();
  return {
    userId: id,
    call,
    /** La de su sesión, para comprobar dónde no sirve. */
    cookie,
    /** Entra otra vez, como en otro dispositivo. */
    openSession,
    /** Lo que no es JSON, como un archivo: la respuesta tal como llega. */
    download: (path: string) => fetchApi("GET", path, undefined, { cookie }),
    /** Manda un archivo como `PUT`, diciendo que es de ese tipo. */
    upload: async (path: string, bytes: Uint8Array, type: string) =>
      replyOf<Failure>(await fetchApi("PUT", path, bytes, { cookie, "content-type": type })),
    /** El estado de una lectura con otras credenciales, sin la sesión. */
    statusWith: async (credentials: Record<string, string>, path: string) =>
      (await fetchApi("GET", path, undefined, credentials)).status,
  };
}

export type TestClient = Awaited<ReturnType<typeof signedInClient>>;
