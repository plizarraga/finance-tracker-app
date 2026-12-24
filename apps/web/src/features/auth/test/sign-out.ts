import { tap, tapInSheet } from "@/test/actions";

/** Cierra la sesión desde Preferencias, sin nada por enviar. */
export async function signOut() {
  await tap("Cerrar sesión");
  await tapInSheet("¿Cerrar sesión?", "Cerrar sesión");
}
