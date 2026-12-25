/** Desde dónde se puede crear una passkey, con el nombre que ve la persona. Lo dice el navegador; si no se sabe, falta. */
export const PASSKEY_DEVICES = ["iPhone", "iPad", "Android", "Mac", "Windows", "Linux"] as const;
export type PasskeyDevice = (typeof PASSKEY_DEVICES)[number];
