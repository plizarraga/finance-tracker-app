// Corre una suite completa de a una por repositorio, entre todos sus worktrees: varias a la vez se ahogan y fallan por tiempo.
// Uso: node scripts/exclusive.ts "<comando>"
//   La que llega mientras otra corre espera su turno y dice a quién. Las pruebas de un solo archivo no pasan por aquí.
// El candado es una transacción de SQLite en la carpeta común de git: si el proceso muere, el sistema lo suelta solo.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { orphansOf } from "./orphans.ts";

const POLL_MS = 1_000;
const LIMIT_MS = 30 * 60_000;
const SQLITE_BUSY = 5;

const command = process.argv[2];
if (command === undefined) {
  console.error('uso: node scripts/exclusive.ts "<comando>"');
  process.exit(1);
}

if (process.env["EXCLUSIVE_HELD"] !== undefined) {
  console.error("Una suite que ya tiene el candado volvió a pedirlo: se esperaría a sí misma.");
  process.exit(1);
}

const root = resolve(import.meta.dirname, "..");
const lockFile =
  process.env["EXCLUSIVE_LOCK_FILE"] ?? resolve(commonGitDir(), "exclusive-suite.db");
const ownerFile = `${lockFile}.owner`;

const lock = new DatabaseSync(lockFile);
await acquire();
closeOrphans();
const status = await run(command);
closeOrphans();
lock.close();
process.exit(status);

function commonGitDir(): string {
  const args = ["rev-parse", "--path-format=absolute", "--git-common-dir"];
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

async function acquire(): Promise<void> {
  const started = Date.now();
  let announced = false;
  while (!tryLock()) {
    if (!announced) console.error(`Otra suite está corriendo; espero mi turno: ${owner()}`);
    announced = true;
    if (Date.now() - started > LIMIT_MS) {
      console.error(`Pasaron 30 minutos y la otra suite no termina: ${owner()}`);
      process.exit(1);
    }
    await sleep(POLL_MS);
  }
  writeFileSync(ownerFile, `pid ${process.pid}, ${root}`);
}

function tryLock(): boolean {
  try {
    lock.exec("BEGIN EXCLUSIVE");
    return true;
  } catch (error) {
    if (error instanceof Error && "errcode" in error && error.errcode === SQLITE_BUSY) return false;
    throw error;
  }
}

function owner(): string {
  try {
    return readFileSync(ownerFile, "utf8");
  } catch {
    return "acaba de empezar";
  }
}

function run(line: string): Promise<number> {
  const child = spawn(line, {
    cwd: root,
    shell: true,
    stdio: "inherit",
    env: { ...process.env, EXCLUSIVE_HELD: "1" },
  });
  // Con Ctrl-C la terminal ya avisa a todo el grupo: aquí solo se espera a que el comando termine.
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => child.kill("SIGTERM"));
  return new Promise((done, fail) => {
    child.on("error", fail);
    child.on("exit", (code) => done(code ?? 1));
  });
}

/** Una corrida cortada con SIGKILL deja vivos los `workerd` de la API. Solo cierra los de este checkout. */
function closeOrphans(): void {
  const processes = execFileSync("ps", ["-axo", "pid=,ppid=,command="], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const orphans = orphansOf(processes, root);
  for (const pid of orphans) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Terminó solo entre que se listó y se cerró.
    }
  }
  if (orphans.length > 0)
    console.error(`Cerré ${orphans.length} workerd huérfanos de este checkout.`);
}
