import type { Env } from "../config/env.ts";
import { toBase64Url } from "./base64url.ts";
import { type P256Keys, toJwk } from "./p256.ts";

/** Con qué se identifica la app ante los servicios push (RFC 8292). */
export type Vapid = P256Keys & {
  /** La dirección `https` de la app: a quién acude el servicio si algo va mal, y con la que se completa cada aviso. */
  subject: string;
};

const LIFETIME_SECONDS = 12 * 60 * 60;
const ECDSA = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };

/** `undefined` si falta algo: la app funciona sin avisos. Un correo de asunto cuenta como falta. */
export function readVapid(
  env: Pick<Env, "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT">,
): Vapid | undefined {
  const {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = env;
  if (!publicKey || !privateKey || !subject?.startsWith("https://")) return undefined;
  return { publicKey, privateKey, subject };
}

const encodeJson = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

/** La cabecera `authorization` para ese dispositivo, firmada con ES256. */
export async function authorizationFor(endpoint: string, vapid: Vapid): Promise<string> {
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + LIFETIME_SECONDS,
    sub: vapid.subject,
  };
  const unsigned = `${encodeJson({ typ: "JWT", alg: "ES256" })}.${encodeJson(claims)}`;
  const key = await crypto.subtle.importKey("jwk", toJwk(vapid), ECDSA, false, ["sign"]);
  const signature = await crypto.subtle.sign(ECDSA, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}
