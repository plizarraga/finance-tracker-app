import { type NewPasskey, type Passkey, passkeyListSchema, type PasskeyDevice } from "contract";
import { cookieFrom, send } from "../../auth/test/auth.ts";
import { type Authenticator, createAuthenticator } from "./authenticator.ts";

/** Lo que el navegador le pide al autenticador. */
export type CreationOptions = {
  challenge: string;
  rp: { id: string };
  authenticatorSelection: { userVerification: string; residentKey: string };
  excludeCredentials: { id: string }[];
};
export type RequestOptions = { challenge: string; rpId: string; userVerification: string };

const join = (...cookies: string[]) => cookies.filter(Boolean).join("; ");

/** Las passkeys de una persona, por la API. `cookie` es la de su sesión. */
export function passkeysOf({ cookie }: { cookie: string }) {
  const askOptions = () => send("POST", "/passkeys/options", undefined, { cookie });
  const save = (body: NewPasskey, challenge: string) =>
    send("POST", "/passkeys", body, { cookie: join(cookie, challenge) });

  /** Los dos pasos de crear: pide las opciones y manda lo que responde el autenticador. */
  async function create(authenticator: Authenticator, device: PasskeyDevice | null = null) {
    const res = await askOptions();
    const response = await authenticator.create(await res.json<CreationOptions>());
    return save({ device, response }, cookieFrom(res));
  }
  const list = async (): Promise<Passkey[]> => {
    const res = await send("GET", "/passkeys", undefined, { cookie });
    return passkeyListSchema.parse(await res.json()).passkeys;
  };

  return {
    askOptions,
    save,
    create,
    list,
    remove: (id: string) => send("DELETE", `/passkeys/${id}`, undefined, { cookie }),
    /** Crea una y la devuelve, con el autenticador que la tiene. */
    async add(options?: Parameters<typeof createAuthenticator>[0], device?: PasskeyDevice) {
      const known = new Set((await list()).map(({ id }) => id));
      const authenticator = await createAuthenticator(options);
      const res = await create(authenticator, device);
      const passkey = (await list()).find(({ id }) => !known.has(id));
      if (!passkey) throw new Error(`No se creó la passkey de prueba: ${res.status}`);
      return { passkey, authenticator };
    },
  };
}

export const askSignInOptions = (ip?: string) =>
  send("POST", "/auth/passkey/options", undefined, { ip });

/** Los dos pasos de entrar, sin sesión. */
export async function signInWith(authenticator: Pick<Authenticator, "use">, ip?: string) {
  const res = await askSignInOptions(ip);
  const response = await authenticator.use(await res.json<RequestOptions>());
  return send("POST", "/auth/passkey", { response }, { ip, cookie: cookieFrom(res) });
}
