import { fromBase64Url } from "./base64url.ts";
import { generateP256Keys, type P256Keys, toJwk } from "./p256.ts";

/** Las llaves que da el navegador al activar los avisos. */
export type SubscriptionKeys = { p256dh: string; auth: string };

type Bytes = Uint8Array<ArrayBuffer>;

const RECORD_SIZE = 4096;
/** Marca el último registro (RFC 8188), y aquí siempre hay uno solo. */
const LAST_RECORD = Uint8Array.of(2);
const ECDH = { name: "ECDH", namedCurve: "P-256" };

const utf8 = (text: string): Bytes => new TextEncoder().encode(text);

const concat = (...parts: Uint8Array[]): Bytes =>
  Uint8Array.from(parts.flatMap((part) => [...part]));

async function hkdf(secret: Bytes, salt: Bytes, info: Bytes, bytes: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const algorithm = { name: "HKDF", hash: "SHA-256", salt, info };
  return new Uint8Array(await crypto.subtle.deriveBits(algorithm, key, bytes * 8));
}

async function sharedSecret(own: P256Keys, theirs: Bytes): Promise<Bytes> {
  const [privateKey, publicKey] = await Promise.all([
    crypto.subtle.importKey("jwk", toJwk(own), ECDH, false, ["deriveBits"]),
    crypto.subtle.importKey("raw", theirs, ECDH, false, []),
  ]);
  // Los tipos de Workers lo llaman `$public`; el runtime y el estándar, `public`.
  const algorithm = { name: "ECDH", public: publicKey } as unknown as { name: string };
  return new Uint8Array(await crypto.subtle.deriveBits(algorithm, privateKey, 256));
}

const freshSecrets = async () => ({
  salt: crypto.getRandomValues(new Uint8Array(16)),
  ...(await generateP256Keys()),
});

/**
 * Cifra un mensaje para un solo dispositivo con `aes128gcm` (RFC 8291). El servicio push lo entrega sin poder
 * leerlo. La sal y el par efímero son nuevos en cada mensaje; solo la prueba del RFC los fija.
 */
export async function encryptPush(
  { p256dh, auth }: SubscriptionKeys,
  plaintext: string,
  secrets?: P256Keys & { salt: Bytes },
): Promise<Bytes> {
  const { salt, ...own } = secrets ?? (await freshSecrets());
  const theirKey = fromBase64Url(p256dh);
  const ownKey = fromBase64Url(own.publicKey);

  const secret = await hkdf(
    await sharedSecret(own, theirKey),
    fromBase64Url(auth),
    concat(utf8("WebPush: info\0"), theirKey, ownKey),
    32,
  );
  const [contentKey, nonce] = await Promise.all([
    hkdf(secret, salt, utf8("Content-Encoding: aes128gcm\0"), 16),
    hkdf(secret, salt, utf8("Content-Encoding: nonce\0"), 12),
  ]);
  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    key,
    concat(utf8(plaintext), LAST_RECORD),
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, recordSize, Uint8Array.of(ownKey.length), ownKey, new Uint8Array(encrypted));
}
