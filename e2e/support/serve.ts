import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDate } from "contract";
import { executeFile } from "../../apps/api/scripts/d1.ts";
import { buildDemoSql } from "../../apps/api/scripts/demo-sql.ts";
import { buildVapidEnv } from "../../apps/api/scripts/vapid-env.ts";
import { buildCreateUserSql } from "../../apps/api/scripts/user-sql.ts";
import { PORTS } from "../../scripts/ports.ts";
import { USER } from "./user.ts";

/*
 * Sirve la app construida sobre una D1 local recién hecha, que se borra al terminar. Corre desde `apps/api`,
 * donde está la configuración de Wrangler. No usa la base ni los secretos de desarrollo.
 */
const port = process.argv[2] ?? String(PORTS.e2e);
const dir = mkdtempSync(join(tmpdir(), "e2e-"));
const target = ["--local", "--persist-to", dir];

const { status, stderr } = spawnSync("wrangler", ["d1", "migrations", "apply", "DB", ...target], {
  encoding: "utf8",
  stdio: ["ignore", "ignore", "pipe"],
});
if (status !== 0) throw new Error(`No se aplicaron las migraciones.\n${stderr}`);
executeFile(target, await buildCreateUserSql(USER));
executeFile(target, buildDemoSql(localDate(new Date())));

const envFile = join(dir, "env");
writeFileSync(
  envFile,
  // Las llaves de los avisos son nuevas en cada corrida.
  `BETTER_AUTH_SECRET=secreto-solo-para-pruebas-0123456789abcdef\n${await buildVapidEnv("https://app.example.com")}`,
);
const server = spawn(
  "wrangler",
  ["dev", "--port", port, "--inspector-port", "0", "--persist-to", dir, "--env-file", envFile],
  { stdio: ["ignore", "inherit", "inherit"] },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill("SIGTERM"));
}
server.on("exit", () => {
  rmSync(dir, { recursive: true, force: true });
  process.exit();
});
