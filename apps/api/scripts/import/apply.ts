import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy, unstable_readConfig } from "wrangler";
import { TARGETS } from "../d1.ts";
import { resolveFolder } from "./folder.ts";
import { differences, measure } from "./measure.ts";
import { simulate } from "./simulate.ts";
import { findOnlyUser, importData } from "./write.ts";

// Se abre desde el principio, como en `create-user.ts`.
const { stderr: terminal } = process;

/** Corre `use` con la base del ambiente. */
async function withTarget(name: string, use: (db: D1Database) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "import-"));
  try {
    const configPath = join(dir, "wrangler.json");
    if (name !== "local") {
      // `remote` va en una configuración aparte: en `wrangler.jsonc`, `pnpm dev` escribiría en remoto.
      const config = unstable_readConfig(
        { config: "wrangler.jsonc", env: name },
        { hideWarnings: true },
      );
      const { account_id, compatibility_date, d1_databases } = config;
      const databases = d1_databases.map((database) => ({ ...database, remote: true }));
      writeFileSync(
        configPath,
        JSON.stringify({
          name: config.name,
          account_id,
          compatibility_date,
          d1_databases: databases,
        }),
      );
    }
    const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>(
      name === "local" ? { remoteBindings: false } : { configPath, persist: false },
    );
    try {
      await use(env.DB);
    } finally {
      await dispose();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** El punto al que se puede regresar la base si algo sale mal. */
function readBookmark(name: string): string {
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "time-travel", "info", "DB", "--env", name, "--json"],
    { encoding: "utf8" },
  );
  const bookmark = status === 0 && (JSON.parse(stdout) as { bookmark?: string }).bookmark;
  if (!bookmark) throw new Error(`No se pudo leer el marcador de Time Travel.\n${stderr}`);
  return bookmark;
}

async function confirm(name: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`\nEscribe «${name}» para importar ahí: `)).trim() === name;
  } finally {
    rl.close();
  }
}

async function main() {
  const [folder, name = ""] = process.argv.slice(2);
  if (!folder || !Object.hasOwn(TARGETS, name)) {
    throw new Error("Uso: pnpm import:apply <carpeta> local|staging|production");
  }
  if (!process.stdin.isTTY) throw new Error("Córrelo en una terminal: ahí se confirma.");
  const { plan, measured } = await simulate(resolveFolder(folder));
  if (!(await confirm(name))) throw new Error("No se confirmó. No se escribió nada.");

  await withTarget(name, async (db) => {
    const userId = await findOnlyUser(db);
    if (name !== "local") {
      console.log(
        `Para regresar la base a como está ahora:\n  pnpm --filter api exec wrangler d1 time-travel restore DB --env ${name} --bookmark=${readBookmark(name)}`,
      );
    }
    await importData(db, userId, plan.data);
    const actual = await measure(db, userId, plan.years);
    const found = differences(plan.data, measured, actual);
    if (found.length > 0) {
      throw new Error(
        `Se importó, pero hay que revisar:\n${found.map((f) => `- ${f}`).join("\n")}`,
      );
    }
    const own = actual.appMovements;
    const kept = own > 0 ? ` Los ${own} movimientos registrados en la app siguen igual.` : "";
    console.log(`Importado en ${name}: coincide con la simulación.${kept}`);
  });
}

try {
  await main();
} catch (error) {
  terminal.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
