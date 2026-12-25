import { localDate } from "contract";
import { executeFile } from "../../apps/api/scripts/d1.ts";
import { buildDemoSql } from "../../apps/api/scripts/demo-sql.ts";
import { buildCreateUserSql } from "../../apps/api/scripts/user-sql.ts";
import { DATABASE_TARGET } from "./database.ts";
import { USER } from "./user.ts";

/*
 * Agrega a la base de esta corrida un usuario con ese correo y sus propios datos de ejemplo, mientras el servidor la
 * usa. Lo corre `withOwnUser`.
 */
const email = process.argv[2] ?? "";
const statements = [
  await buildCreateUserSql({ ...USER, email }, { allowOthers: true }),
  buildDemoSql(localDate(new Date()), { onlyFor: email }),
  // Cada usuario inicia sesión: sin esto, la sexta entrada seguida chocaría con el límite de intentos.
  "DELETE FROM rate_limit;\n",
];
executeFile(DATABASE_TARGET, statements.join("\n"));
