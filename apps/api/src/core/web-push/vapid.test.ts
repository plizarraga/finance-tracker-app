import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { fromBase64Url } from "./base64url.ts";
import { authorizationFor, readVapid } from "./vapid.ts";

/** El par del ejemplo del RFC 8291: es público, no protege nada. */
const VAPID = {
  publicKey:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  subject: "https://app.example.com",
};
const NOW = new Date("2026-04-02T16:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Las partes de `vapid t=…, k=…`. */
const partsOf = (authorization: string) => {
  const [, token = "", key = ""] = /^vapid t=([^,]+), k=(.+)$/.exec(authorization) ?? [];
  const [header = "", claims = "", signature = ""] = token.split(".");
  const read = (part: string) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
  return {
    key,
    header: read(header),
    claims: read(claims),
    signed: new TextEncoder().encode(`${header}.${claims}`),
    signature: fromBase64Url(signature),
  };
};

test("la firma se comprueba con la llave pública que viaja en la cabecera", async () => {
  const authorization = await authorizationFor("https://fcm.googleapis.com/fcm/send/abc", VAPID);

  const { key, signature, signed } = partsOf(authorization);
  const algorithm = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
  const publicKey = await crypto.subtle.importKey("raw", fromBase64Url(key), algorithm, false, [
    "verify",
  ]);

  expect(key).toBe(VAPID.publicKey);
  expect(await crypto.subtle.verify(algorithm, publicKey, signature, signed)).toBe(true);
});

test("dice para qué servicio es, quién manda y vence en 12 horas", async () => {
  const authorization = await authorizationFor("https://fcm.googleapis.com/fcm/send/abc", VAPID);

  const { header, claims } = partsOf(authorization);

  expect(header).toEqual({ typ: "JWT", alg: "ES256" });
  expect(claims).toEqual({
    aud: "https://fcm.googleapis.com",
    exp: Date.parse("2026-04-03T04:00:00Z") / 1000,
    sub: "https://app.example.com",
  });
});

const ENV = {
  VAPID_PUBLIC_KEY: VAPID.publicKey,
  VAPID_PRIVATE_KEY: VAPID.privateKey,
  VAPID_SUBJECT: VAPID.subject,
};

test("con las tres llaves hay avisos", () => {
  expect(readVapid(ENV)).toEqual(VAPID);
});

test.each([
  ["falta la pública", { VAPID_PUBLIC_KEY: undefined }],
  ["falta la privada", { VAPID_PRIVATE_KEY: "" }],
  ["falta el asunto", { VAPID_SUBJECT: "" }],
  ["el asunto es un correo", { VAPID_SUBJECT: "mailto:ana@example.com" }],
])("no hay avisos si %s", (_case, change) => {
  expect(readVapid({ ...ENV, ...change })).toBeUndefined();
});
