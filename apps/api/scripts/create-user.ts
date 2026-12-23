import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { buildCreateUserSql } from "./user-sql.ts";

// Se abre desde el principio: con la terminal ya cerrada, abrirla dejaría el proceso colgado en macOS.
const { stderr: terminal } = process;

const TARGETS: Record<string, string[]> = {
  local: ["--local"],
  staging: ["--env", "staging", "--remote"],
  production: ["--env", "production", "--remote"],
};

function execute(args: string[]): string {
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "execute", "DB", ...args, "--json", "--yes"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  if (status === 0) return stdout;
  // La consulta que se muestra al fallar es la de contar; la que lleva los datos nunca se imprime.
  if (args.includes("--command")) console.error(stdout, stderr);
  throw new Error("Wrangler no pudo consultar la base. ¿Ya aplicaste las migraciones?");
}

function countUsers(target: string[]): number {
  const out = execute([...target, "--command", "SELECT COUNT(*) AS n FROM user"]);
  const [result] = JSON.parse(out) as { results: { n: number }[] }[];
  const n = result?.results[0]?.n;
  if (typeof n !== "number") throw new Error("Wrangler respondió algo que no se esperaba.");
  return n;
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

/** Lee una línea en modo crudo: la terminal no muestra lo que se escribe. */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (settle: () => void) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      settle();
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(() => resolve(value));
        if (char === "\u0003") return finish(() => reject(new Error("Cancelado.")));
        if (char === "\u007f" || char === "\b") value = Array.from(value).slice(0, -1).join("");
        else if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const name = process.argv[2] ?? "";
  const target = TARGETS[name];
  if (!target) throw new Error("Uso: pnpm user:create local|staging|production");
  if (!process.stdin.isTTY) throw new Error("Córrelo en una terminal: los datos se piden ahí.");
  if (countUsers(target) > 0) {
    console.log(`Ya hay un usuario en ${name}. No se hizo nada.`);
    return;
  }

  const email = await ask("Correo: ");
  const fullName = await ask("Nombre: ");
  const password = await askHidden("Contraseña (12 caracteres o más, no se muestra): ");
  if ((await askHidden("Repite la contraseña: ")) !== password) {
    throw new Error("Las contraseñas no coinciden.");
  }
  const sql = await buildCreateUserSql({ email, name: fullName, password });

  // Con estos oyentes Node no muere a media escritura: termina Wrangler y se llega al `finally`.
  const ignore = () => {};
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, ignore);
  // `mkdtemp` crea la carpeta solo para esta cuenta del sistema.
  const dir = mkdtempSync(join(tmpdir(), "user-"));
  try {
    const file = join(dir, "user.sql");
    writeFileSync(file, sql, { mode: 0o600 });
    execute([...target, "--file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (countUsers(target) !== 1) throw new Error("El usuario no quedó creado.");
  console.log(`Usuario creado en ${name}.`);
}

try {
  await main();
} catch (error) {
  terminal.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
