/** Reconocible a la vista y para los programas que buscan secretos publicados por error. */
const PREFIX = "ftmcp_";
const TOKEN = /^ftmcp_[\w-]{43}$/;

/** Un token nuevo, con 256 bits al azar. */
export function createToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return PREFIX + Buffer.from(bytes).toString("base64url");
}

/** Lo que no tiene la forma de un token ni se busca en la base. */
export const isToken = (text: string): boolean => TOKEN.test(text);

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}
