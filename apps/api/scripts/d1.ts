import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Los argumentos de Wrangler para cada ambiente. */
export const TARGETS: Record<string, string[]> = {
  local: ["--local"],
  staging: ["--env", "staging", "--remote"],
  production: ["--env", "production", "--remote"],
};

function execute(args: string[]): string {
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "execute", "DB", ...args, "--json", "--yes"],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      // Wrangler guarda en el disco todo lo que imprime, y una respuesta puede llevar correos.
      env: { ...process.env, WRANGLER_WRITE_LOGS: "false" },
    },
  );
  if (status === 0) return stdout;
  // Solo se muestra una consulta que falla; un archivo puede llevar datos y nunca se imprime.
  if (args.includes("--command")) console.error(stdout, stderr);
  throw new Error("Wrangler no pudo consultar la base. ¿Ya aplicaste las migraciones?");
}

/** Los renglones que responde una consulta. */
export function queryRows<Row>(target: string[], sql: string): Row[] {
  const out = execute([...target, "--command", sql]);
  const [result] = JSON.parse(out) as { results: Row[] }[];
  if (!result) throw new Error("Wrangler respondió algo que no se esperaba.");
  return result.results;
}

/** Una consulta que responde un renglón de puros números, como los conteos. */
export function queryNumbers<Key extends string>(
  target: string[],
  sql: string,
  keys: Key[],
): Record<Key, number> {
  const [row] = queryRows<Record<Key, number>>(target, sql);
  if (!row || keys.some((key) => typeof row[key] !== "number")) {
    throw new Error("Wrangler respondió algo que no se esperaba.");
  }
  return row;
}

/** Corre un archivo SQL sin dejarlo en el disco. */
export function executeFile(target: string[], sql: string): void {
  // Con estos oyentes Node no muere a media escritura: termina Wrangler y se llega al `finally`.
  const ignore = () => {};
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, ignore);
  // `mkdtemp` crea la carpeta solo para esta cuenta del sistema.
  const dir = mkdtempSync(join(tmpdir(), "d1-"));
  try {
    const file = join(dir, "script.sql");
    writeFileSync(file, sql, { mode: 0o600 });
    execute([...target, "--file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** El punto al que se puede regresar la base si algo sale mal. */
export function readBookmark(name: string): string {
  const { status, stdout, stderr } = spawnSync(
    "wrangler",
    ["d1", "time-travel", "info", "DB", "--env", name, "--json"],
    { encoding: "utf8" },
  );
  const bookmark = status === 0 && (JSON.parse(stdout) as { bookmark?: string }).bookmark;
  if (!bookmark) throw new Error(`No se pudo leer el marcador de Time Travel.\n${stderr}`);
  return bookmark;
}

/** El comando que regresa la base a ese punto. */
export const restoreCommand = (name: string, bookmark: string) =>
  `pnpm --filter api exec wrangler d1 time-travel restore DB --env ${name} --bookmark=${bookmark}`;
