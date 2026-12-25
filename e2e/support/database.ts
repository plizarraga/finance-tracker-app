import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const api = resolve(import.meta.dirname, "../../apps/api");

/*
 * La carpeta de la base de esta corrida. La elige el primer proceso que carga la configuración, y los demás la heredan
 * en su entorno: el servidor, que la crea y la borra, y los que corren las pruebas. Cada corrida tiene la suya, así que
 * dos worktrees no chocan.
 */
process.env.E2E_DATABASE_DIR ??= join(tmpdir(), `e2e-${randomUUID()}`);

export const DATABASE_DIR = process.env.E2E_DATABASE_DIR;

/** Los argumentos con los que Wrangler llega a esa base. */
export const DATABASE_TARGET = ["--local", "--persist-to", DATABASE_DIR];

/** Un script de `support/` que usa Wrangler corre desde `apps/api`, donde está su configuración. */
export const WRANGLER_PROCESS = {
  cwd: api,
  env: {
    PATH: `${resolve(api, "node_modules/.bin")}${delimiter}${process.env.PATH ?? ""}`,
    WRANGLER_HIDE_BANNER: "true",
    E2E_DATABASE_DIR: DATABASE_DIR,
  },
};
