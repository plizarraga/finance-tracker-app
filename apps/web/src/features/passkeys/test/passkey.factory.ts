import type { Passkey } from "contract";

/** Una passkey creada el 22 de diciembre de 2026 en un iPhone. */
export const buildPasskey = (change: Pick<Passkey, "id"> & Partial<Passkey>): Passkey => ({
  provider: "Contraseñas de Apple",
  device: "iPhone",
  createdAt: new Date(2026, 11, 22, 12).getTime(),
  ...change,
});
