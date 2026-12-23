import { fromBase64Url, toBase64Url } from "./base64url.ts";

/** Un par P-256 como viaja en Web Push: la pública sin comprimir (65 bytes) y la privada, ambas en base64url. */
export type P256Keys = { publicKey: string; privateKey: string };

export const KEY_BYTES = 65;

/** WebCrypto no importa una privada suelta: el JWK pide también las dos coordenadas de la pública. */
export function toJwk({ publicKey, privateKey }: P256Keys): JsonWebKey {
  const point = fromBase64Url(publicKey);
  return {
    kty: "EC",
    crv: "P-256",
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33, KEY_BYTES)),
    d: privateKey,
  };
}

export async function generateP256Keys(): Promise<P256Keys> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const [raw, jwk] = await Promise.all([
    crypto.subtle.exportKey("raw", pair.publicKey) as Promise<ArrayBuffer>,
    crypto.subtle.exportKey("jwk", pair.privateKey) as Promise<JsonWebKey>,
  ]);
  return { publicKey: toBase64Url(new Uint8Array(raw)), privateKey: jwk.d ?? "" };
}
