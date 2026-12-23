import { tap } from "@/test/actions";
import { fill } from "@/test/fields";
import { USER } from "@/test/signed-in-api";

export async function fillCredentials(email = USER.email) {
  await fill("Correo", email);
  await fill("Contraseña", "una-clave-de-prueba");
}

export async function signIn(email?: string) {
  await fillCredentials(email);
  await tap("Entrar");
}
