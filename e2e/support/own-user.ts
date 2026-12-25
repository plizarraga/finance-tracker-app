import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { test } from "@playwright/test";
import { post } from "./api.ts";
import { WRANGLER_PROCESS } from "./database.ts";
import { USER } from "./user.ts";

const run = promisify(execFile);
const ADD_USER = resolve(import.meta.dirname, "add-user.ts");

/**
 * Cada prueba del archivo empieza con la sesión de un usuario nuevo, con sus propios datos de ejemplo. Es para las que
 * guardan algo que la API no puede borrar: no hay nada que restaurar, y las demás no lo ven.
 * Devuelve cómo leer su correo dentro de la prueba.
 */
export function withOwnUser(): () => string {
  let email = "";
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(async ({ page }) => {
    email = `prueba-${randomUUID()}@example.com`;
    await run(process.execPath, [ADD_USER, email], {
      cwd: WRANGLER_PROCESS.cwd,
      env: { ...process.env, ...WRANGLER_PROCESS.env },
    });
    await post(page, "/auth/sign-in/email", { email, password: USER.password });
  });
  return () => email;
}
