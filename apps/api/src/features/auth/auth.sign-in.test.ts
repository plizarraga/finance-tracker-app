import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { app } from "../../app.ts";
import { cookieFrom, createUser, getSession, send, signIn, signOut, USER } from "./test/auth.ts";

beforeEach(createUser);

test("con los datos correctos responde una cookie de 90 días que JavaScript no lee", async () => {
  const res = await signIn({ email: USER.email, password: USER.password });

  expect(res.status).toBe(204);
  expect(res.headers.getSetCookie().join("; ").split("; ")).toEqual(
    expect.arrayContaining(["HttpOnly", "SameSite=Lax", "Max-Age=7776000"]),
  );
});

test("esa cookie abre la sesión de quien entró", async () => {
  const cookie = cookieFrom(await signIn({ email: USER.email }));

  const res = await getSession(cookie);

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ user: { name: USER.name, email: USER.email } });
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
  expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
});

test("publicado, la cookie solo viaja por HTTPS", async () => {
  const request = new Request("https://app.test/api/v1/auth/sign-in/email", {
    method: "POST",
    headers: { origin: "https://app.test", "content-type": "application/json" },
    body: JSON.stringify({ email: USER.email, password: USER.password }),
  });

  const res = await app.request(request, undefined, { ...env, ENVIRONMENT: "production" });

  expect(res.status).toBe(204);
  expect(res.headers.getSetCookie()[0]).toMatch(/^__Secure-.*; Secure/);
});

describe("desde otro origen", () => {
  const FORBIDDEN = { error: { code: "forbidden" } };

  test.each([["https://ajeno.example"], ["null"], [null]])("rechaza %s", async (origin) => {
    const res = await signIn({}, { origin });

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject(FORBIDDEN);
  });

  test("tampoco deja cerrar una sesión abierta", async () => {
    const cookie = cookieFrom(await signIn());

    const res = await signOut({ cookie, origin: "https://ajeno.example" });
    const session = await getSession(cookie);

    expect(res.status).toBe(403);
    expect(session.status).toBe(200);
  });
});
