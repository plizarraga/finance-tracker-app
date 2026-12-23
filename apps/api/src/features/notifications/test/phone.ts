import type { PushDevice, PushMessage } from "contract";
import { uniqueId } from "contract/test";
import { toBase64Url } from "../../../core/web-push/base64url.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

async function hkdf(secret: ArrayBuffer, salt: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8);
}

/**
 * Un teléfono inventado, con sus llaves de verdad: lo que le llega solo se puede leer descifrándolo, como hace el
 * navegador (RFC 8291).
 */
export async function createPhone(timeZone = "America/Hermosillo", host = "fcm.googleapis.com") {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const pair = (await crypto.subtle.generateKey(curve, true, ["deriveBits"])) as CryptoKeyPair;
  const publicKey = new Uint8Array(
    (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const device: PushDevice = {
    endpoint: `https://${host}/fcm/send/${uniqueId()}`,
    keys: { p256dh: toBase64Url(publicKey), auth: toBase64Url(auth) },
    timeZone,
  };

  /** Descifra un cuerpo `aes128gcm`: sal (16), tamaño (4), largo de la llave (1), llave (65) y el texto cifrado. */
  async function read(body: Uint8Array): Promise<PushMessage> {
    const salt = body.slice(0, 16);
    const serverKey = body.slice(21, 86);
    const theirs = await crypto.subtle.importKey("raw", serverKey, curve, false, []);
    const shared = await crypto.subtle.deriveBits(
      { name: "ECDH", public: theirs } as unknown as { name: string },
      pair.privateKey,
      256,
    );
    const info = Uint8Array.from([...utf8("WebPush: info\0"), ...publicKey, ...serverKey]);
    const secret = await hkdf(shared, auth, info, 32);
    const contentKey = await hkdf(secret, salt, utf8("Content-Encoding: aes128gcm\0"), 16);
    const iv = await hkdf(secret, salt, utf8("Content-Encoding: nonce\0"), 12);
    const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["decrypt"]);
    const padded = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, body.slice(86));
    return JSON.parse(new TextDecoder().decode(new Uint8Array(padded).slice(0, -1)));
  }

  return { device, read };
}

export type Phone = Awaited<ReturnType<typeof createPhone>>;
