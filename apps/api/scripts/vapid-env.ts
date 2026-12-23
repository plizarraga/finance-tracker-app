import { generateP256Keys } from "../src/core/web-push/p256.ts";

/**
 * Llaves VAPID nuevas, en el formato de `.dev.vars` y de `wrangler secret bulk`. El asunto es la dirección de la app
 * y no un correo, porque se lo lleva cada servicio push.
 */
export async function buildVapidEnv(appUrl: string): Promise<string> {
  const url = URL.canParse(appUrl) ? new URL(appUrl) : undefined;
  if (url?.protocol !== "https:") {
    throw new Error("Uso: pnpm vapid:keys https://la-direccion-de-la-app");
  }
  const { publicKey, privateKey } = await generateP256Keys();
  return [
    `VAPID_PUBLIC_KEY=${publicKey}`,
    `VAPID_PRIVATE_KEY=${privateKey}`,
    `VAPID_SUBJECT=${url.origin}`,
    "",
  ].join("\n");
}
