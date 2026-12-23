/*
 * Lo que la persona eligió para este dispositivo: es lo único que sobrevive a su sesión, para que los avisos vuelvan
 * cuando ella entre otra vez y no se activen para otra persona. De ella solo queda una huella corta de su correo:
 * basta para distinguir a dos personas y no para saber quién es (ADR 0013).
 */

export const DEVICE_CHOICE_KEY = "notices-here";

type Choice = { person: string; isOn: boolean };

async function fingerprint(email: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  return Array.from(new Uint8Array(digest, 0, 4), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function saveChoice(email: string, isOn: boolean): Promise<void> {
  const choice: Choice = { person: await fingerprint(email), isOn };
  try {
    localStorage.setItem(DEVICE_CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Sin poder guardar, `canReactivate` tampoco podrá leer y no activa nada.
  }
}

/** Se pueden activar sin preguntar: esa persona los dejó encendidos aquí, o nadie ha elegido nada. */
export async function canReactivate(email: string): Promise<boolean> {
  try {
    const saved = localStorage.getItem(DEVICE_CHOICE_KEY);
    if (saved === null) return true;
    const choice = JSON.parse(saved) as Partial<Choice> | null;
    return choice?.isOn === true && choice.person === (await fingerprint(email));
  } catch {
    // Ilegible: pudo ser un «no».
    return false;
  }
}
