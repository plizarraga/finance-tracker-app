import { env, exports } from "cloudflare:workers";
import type { PasswordChange } from "contract";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { buildCreateUserSql } from "../../../scripts/user-sql.ts";
import { runSql } from "../../test/run-sql.ts";
import { app } from "../../app.ts";

const ORIGIN = "http://app.test";
const USER = { email: "prueba@example.com", name: "Prueba", password: "una-clave-de-prueba" };
const DAY = 24 * 60 * 60 * 1000;

type Options = { ip?: string; origin?: string | null; cookie?: string };

function request(method: string, path: string, body?: unknown, options: Options = {}) {
  const { ip = "203.0.113.1", origin = ORIGIN, cookie } = options;
  const headers = new Headers({ "cf-connecting-ip": ip });
  if (origin) headers.set("origin", origin);
  if (cookie) headers.set("cookie", cookie);
  if (body) headers.set("content-type", "application/json");
  return new Request(`${ORIGIN}/api/v1${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

const send = (...args: Parameters<typeof request>) => exports.default.fetch(request(...args));

const signIn = (change: Partial<typeof USER> = {}, options?: Options) => {
  const { email, password } = { ...USER, ...change };
  return send("POST", "/auth/sign-in/email", { email, password }, options);
};

const cookieFrom = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

beforeEach(async () => runSql(await buildCreateUserSql(USER)));

describe("sin sesión", () => {
  test.each([
    ["GET", "/session"],
    ["GET", "/cualquier-cosa"],
    ["POST", "/auth/sign-out"],
    ["POST", "/auth/change-password"],
    ["POST", "/auth/sign-up/email"],
    ["GET", "/auth/get-session"],
  ])("%s %s responde 401 con la forma única de error", async (method, path) => {
    const res = await send(method, path);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Inicia sesión para continuar." },
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("inicio de sesión", () => {
  test("con los datos correctos abre una sesión de 90 días en una cookie que JavaScript no lee", async () => {
    const res = await signIn();
    expect(res.status).toBe(204);
    const cookie = res.headers.getSetCookie().join("\n");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=7776000");

    const session = await send("GET", "/session", undefined, { cookie: cookieFrom(res) });
    expect(session.status).toBe(200);
    expect(await session.json()).toEqual({ user: { name: USER.name, email: USER.email } });
  });

  test.each([
    ["contraseña equivocada", { password: "otra-clave-cualquiera" }],
    ["correo que no existe", { email: "nadie@example.com" }],
  ])("con %s responde lo mismo y no abre sesión", async (_, change) => {
    const res = await signIn(change);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: {
        code: "invalid_credentials",
        message: "El correo o la contraseña no son correctos.",
      },
    });
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  test("con un cuerpo que no es válido responde 400", async () => {
    const res = await send("POST", "/auth/sign-in/email", { email: "prueba" });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_request");
  });

  test("publicado, la cookie solo viaja por HTTPS", async () => {
    const res = await app.request(
      new Request("https://app.test/api/v1/auth/sign-in/email", {
        method: "POST",
        headers: { origin: "https://app.test", "content-type": "application/json" },
        body: JSON.stringify({ email: USER.email, password: USER.password }),
      }),
      undefined,
      { ...env, ENVIRONMENT: "production" },
    );
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie()[0]).toMatch(/^__Secure-.*; Secure/);
  });
});

describe("límite de intentos", () => {
  const WRONG = { password: "otra-clave-cualquiera" };

  /** Hace como si hubiera pasado más de un minuto desde los intentos ya contados. */
  const passWindow = () =>
    env.DB.prepare("UPDATE rate_limit SET last_request = last_request - 61000").run();

  const attemptFromManyIps = async (attempts: number) => {
    const statuses: number[] = [];
    for (let i = 1; i <= attempts; i++) {
      statuses.push((await signIn(WRONG, { ip: `198.51.100.${i}` })).status);
    }
    return statuses;
  };

  /** Deja la cuenta con esos intentos fallidos. */
  const failFromManyIps = async (attempts: number) => {
    const statuses = await attemptFromManyIps(attempts);
    if (statuses.some((status) => status !== 401)) {
      throw new Error(`No se prepararon los intentos fallidos: ${statuses.join()}`);
    }
  };

  test("una IP que insiste contra la cuenta no deja fuera a la dueña", async () => {
    for (let window = 1; window <= 3; window++) {
      for (let i = 1; i <= 40; i++) {
        const res = await signIn(WRONG, { ip: "198.51.100.1" });
        expect(res.status).toBe(i <= 5 ? 401 : 429);
      }
      expect((await signIn({}, { ip: "203.0.113.9" })).status).toBe(204);
      await passWindow();
    }
  });

  test("una IP bloqueada no escribe filas aunque invente correos", async () => {
    const attempt = (i: number) => signIn({ email: `nadie${i}@example.com` });
    const rows = () => env.DB.prepare("SELECT COUNT(*) AS n FROM rate_limit").first<number>("n");
    for (let i = 1; i <= 5; i++) expect((await attempt(i)).status).toBe(401);
    const before = await rows();
    for (let i = 6; i <= 25; i++) expect((await attempt(i)).status).toBe(429);
    expect(await rows()).toBe(before);
  });

  test("varias IP contra una cuenta la bloquean a los 30 intentos, aun con la contraseña correcta", async () => {
    await failFromManyIps(30);
    const signInAsOwner = () => signIn({ email: "PRUEBA@example.com" }, { ip: "203.0.113.9" });
    const res = await signInAsOwner();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: {
        code: "too_many_attempts",
        message: "Demasiados intentos. Espera un minuto y vuelve a probar.",
      },
    });
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.getSetCookie()).toEqual([]);

    await passWindow();
    expect((await signInAsOwner()).status).toBe(204);
  });

  test("bloquea la IP al sexto intento aunque cada uno pruebe otro correo", async () => {
    for (let i = 1; i <= 5; i++) {
      expect((await signIn({ email: `nadie${i}@example.com` })).status).toBe(401);
    }
    const res = await signIn();
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("too_many_attempts");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("entrar bien pone la cuenta en cero", async () => {
    await failFromManyIps(29);
    expect((await signIn({}, { ip: "203.0.113.9" })).status).toBe(204);
    expect(await attemptFromManyIps(2)).toEqual([401, 401]);
  });
});

describe("otro origen", () => {
  test.each([["https://ajeno.example"], ["null"], [null]])(
    "rechaza el origen %s",
    async (origin) => {
      const res = await signIn({}, { origin });
      expect(res.status).toBe(403);
      expect(await errorCode(res)).toBe("forbidden");
    },
  );

  test("tampoco deja cerrar una sesión abierta", async () => {
    const cookie = cookieFrom(await signIn());
    const res = await send("POST", "/auth/sign-out", undefined, {
      cookie,
      origin: "https://ajeno.example",
    });
    expect(res.status).toBe(403);
    expect((await send("GET", "/session", undefined, { cookie })).status).toBe(200);
  });
});

describe("con sesión", () => {
  test("cerrar sesión la invalida en el servidor", async () => {
    const cookie = cookieFrom(await signIn());
    expect((await send("POST", "/auth/sign-out", undefined, { cookie })).status).toBe(204);
    expect((await send("GET", "/session", undefined, { cookie })).status).toBe(401);
  });

  test("el registro está cerrado", async () => {
    const cookie = cookieFrom(await signIn());
    const body = { email: "otra@example.com", name: "Otra", password: "una-clave-de-prueba" };
    expect((await send("POST", "/auth/sign-up/email", body, { cookie })).status).toBe(404);
  });

  test("usarla la renueva por otros 90 días", async () => {
    const cookie = cookieFrom(await signIn());
    await env.DB.prepare("UPDATE session SET expires_at = ?")
      .bind(Date.now() + 80 * DAY)
      .run();
    const res = await send("GET", "/session", undefined, { cookie });
    expect(res.headers.getSetCookie().join()).toContain("Max-Age=7776000");
    const expiresAt = await env.DB.prepare("SELECT expires_at FROM session").first<number>(
      "expires_at",
    );
    expect(expiresAt).toBeGreaterThan(Date.now() + 89 * DAY);
  });

  test("una sesión vencida ya no sirve", async () => {
    const cookie = cookieFrom(await signIn());
    await env.DB.prepare("UPDATE session SET expires_at = ?")
      .bind(Date.now() - 1000)
      .run();
    expect((await send("GET", "/session", undefined, { cookie })).status).toBe(401);
  });

  test("cambiar la contraseña cierra las demás sesiones y deja la actual", async () => {
    const other = cookieFrom(await signIn());
    const cookie = cookieFrom(await signIn());
    const newPassword = "otra-clave-de-prueba";
    const res = await send(
      "POST",
      "/auth/change-password",
      { currentPassword: USER.password, newPassword },
      { cookie },
    );
    expect(res.status).toBe(204);
    const session = (c: string) => send("GET", "/session", undefined, { cookie: c });
    expect((await session(cookieFrom(res))).status).toBe(200);
    expect((await session(other)).status).toBe(401);
    expect((await signIn()).status).toBe(401);
    expect((await signIn({ password: newPassword })).status).toBe(204);
  });

  test("no cambia la contraseña si la actual está mal o la nueva es corta", async () => {
    const cookie = cookieFrom(await signIn());
    const change = (body: PasswordChange) =>
      send("POST", "/auth/change-password", body, { cookie });
    const wrong = await change({
      currentPassword: "equivocada",
      newPassword: "otra-clave-de-prueba",
    });
    expect(wrong.status).toBe(400);
    expect(await errorCode(wrong)).toBe("invalid_password");
    const short = await change({ currentPassword: USER.password, newPassword: "corta" });
    expect(short.status).toBe(400);
  });
});
