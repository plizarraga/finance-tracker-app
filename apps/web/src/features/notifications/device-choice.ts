import { tryStorage } from "@/shared/utils/try-storage";

/*
 * Lo que eligió para este dispositivo la última persona que lo encendió o lo apagó. Es lo único que sobrevive a su
 * sesión, para que los avisos vuelvan cuando ella entre otra vez y no se activen para otra. De ella queda una huella
 * corta de su correo: es un seudónimo sin sal, no un dato anónimo. No dice el correo, pero quien ya sospeche de uno
 * puede comprobarlo (ADR 0013).
 */

export const DEVICE_CHOICE_KEY = "notices-here";

type Choice = { fingerprint: string; isOn: boolean };

async function fingerprintOf(email: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  return Array.from(new Uint8Array(digest, 0, 4), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function saveChoice(email: string, isOn: boolean): Promise<void> {
  const choice: Choice = { fingerprint: await fingerprintOf(email), isOn };
  tryStorage(() => localStorage.setItem(DEVICE_CHOICE_KEY, JSON.stringify(choice)));
}

/** Se pueden activar sin preguntar: la última que eligió aquí fue esa persona, y los dejó encendidos. */
export async function canReactivate(email: string): Promise<boolean> {
  try {
    const choice = JSON.parse(
      localStorage.getItem(DEVICE_CHOICE_KEY) ?? "null",
    ) as Partial<Choice> | null;
    return choice?.isOn === true && choice.fingerprint === (await fingerprintOf(email));
  } catch {
    return false;
  }
}
