import { vi } from "vite-plus/test";

const bytes = () => new Uint8Array([1, 2, 3]).buffer;
const credential = (response: object) => ({
  id: "credencial-inventada",
  rawId: bytes(),
  type: "public-key",
  response,
  getClientExtensionResults: () => ({}),
});

/** Lo que manda el navegador cuando la persona cierra la hoja del sistema, o cuando se acaba el tiempo. */
export const cancel = () => Promise.reject(new DOMException("Cancelado", "NotAllowedError"));

/** Un navegador que crea y usa passkeys sin preguntar. `create` y `get` se cambian para que algo falle o tarde. */
export function passkeyBrowser() {
  const browser = {
    create: async (): Promise<unknown> =>
      credential({ clientDataJSON: bytes(), attestationObject: bytes() }),
    get: async (): Promise<unknown> =>
      credential({ clientDataJSON: bytes(), authenticatorData: bytes(), signature: bytes() }),
  };
  vi.stubGlobal("PublicKeyCredential", class {});
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: { create: () => browser.create(), get: () => browser.get() },
  });
  return browser;
}

export const openFrom = (userAgent: string, maxTouchPoints = 0) =>
  Object.defineProperties(navigator, {
    userAgent: { configurable: true, value: userAgent },
    maxTouchPoints: { configurable: true, value: maxTouchPoints },
  });

/** Deja el navegador como lo trae jsdom, que no conoce las passkeys. */
export function removePasskeyBrowser() {
  vi.unstubAllGlobals();
  for (const name of ["credentials", "userAgent", "maxTouchPoints"])
    Reflect.deleteProperty(navigator, name);
}
