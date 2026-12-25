import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "contract";
import { z } from "zod";
import { quote } from "./quote.ts";

const newUserSchema = z.object({
  email: z.email("El correo no es válido.").max(254, "El correo es demasiado largo."),
  name: z.string().min(1, "Falta el nombre.").max(100, "El nombre es demasiado largo."),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `La contraseña debe tener ${PASSWORD_MIN_LENGTH} caracteres o más.`)
    .max(PASSWORD_MAX_LENGTH, `La contraseña puede tener hasta ${PASSWORD_MAX_LENGTH} caracteres.`),
});

export type NewUser = z.infer<typeof newUserSchema>;

/**
 * Arma el SQL que crea al único usuario. Las dos sentencias dependen de que no haya ninguno: si ya
 * existe uno, no insertan nada. Lanza un error con un mensaje para la persona si algo no es válido.
 * `allowOthers` quita esa protección: es solo para `e2e/`, donde una prueba puede tener su propio usuario.
 */
export async function buildCreateUserSql(
  input: NewUser,
  { allowOthers = false }: { allowOthers?: boolean } = {},
): Promise<string> {
  const parsed = newUserSchema.safeParse({
    ...input,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
  });
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join(" "));
  const { email, name, password } = parsed.data;

  const id = quote(randomUUID());
  const now = Date.now();
  const hash = quote(await hashPassword(password));
  return [
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)`,
    `SELECT ${id}, ${quote(name)}, ${quote(email)}, 1, ${now}, ${now}`,
    allowOthers ? ";" : "WHERE NOT EXISTS (SELECT 1 FROM user);",
    `INSERT INTO account (id, user_id, account_id, provider_id, password, created_at, updated_at)`,
    `SELECT ${quote(randomUUID())}, ${id}, ${id}, 'credential', ${hash}, ${now}, ${now}`,
    `WHERE EXISTS (SELECT 1 FROM user WHERE id = ${id});`,
    "",
  ].join("\n");
}
