import { toBase64Url } from "./base64url.ts";
import { encryptPush, type SubscriptionKeys } from "./encrypt.ts";
import { authorizationFor, type Vapid } from "./vapid.ts";

export type PushSubscription = SubscriptionKeys & { endpoint: string };

export type Push = {
  payload: string;
  /** Uno nuevo con el mismo sustituye al que el servicio aún no entrega. */
  topic: string;
  /** Cuánto lo guarda el servicio si el dispositivo está apagado. */
  ttlSeconds: number;
  urgency: "normal" | "high";
};

/** `gone`: esa suscripción ya no existe y no volverá. `failed`: puede servir más tarde. */
export type PushOutcome = "sent" | "gone" | "failed";

const TIMEOUT_MS = 10_000;

/** El RFC 8030 admite hasta 32 caracteres de base64url. */
async function toTopicHeader(topic: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(topic));
  return toBase64Url(new Uint8Array(digest)).slice(0, 32);
}

const failed = (reason: string | number): PushOutcome => {
  console.error("No se envió un aviso", { reason });
  return "failed";
};

/** Nunca lanza. Del error se registra solo el nombre, porque su mensaje puede traer la dirección del dispositivo. */
export async function sendPush(
  vapid: Vapid,
  { endpoint, ...keys }: PushSubscription,
  { payload, topic, ttlSeconds, urgency }: Push,
): Promise<PushOutcome> {
  try {
    const { status, ok } = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: await authorizationFor(endpoint, vapid),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        topic: await toTopicHeader(topic),
        ttl: String(ttlSeconds),
        urgency,
      },
      body: await encryptPush(keys, payload),
      // La dirección se revisó al guardarla; seguir una redirección se saltaría esa revisión.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (ok) return "sent";
    return status === 404 || status === 410 ? "gone" : failed(status);
  } catch (error) {
    return failed(error instanceof Error ? error.name : "Error");
  }
}
