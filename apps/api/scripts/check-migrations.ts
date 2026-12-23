import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

// Falla si el esquema de Drizzle y las migraciones difieren: genera sobre una copia y mira si salió algo
// nuevo. Sin entrada, para que un cambio que Drizzle quiera preguntar (un renombre) también falle.
const copy = mkdtempSync(join(tmpdir(), "migrations-"));
let failure: string | undefined;
try {
  cpSync("migrations", copy, { recursive: true });
  const { status, stdout, stderr } = spawnSync(
    "drizzle-kit",
    // drizzle-kit antepone `./` a la carpeta de salida: por eso va relativa.
    [
      "generate",
      "--dialect=sqlite",
      "--schema=./src/core/database/schema.ts",
      `--out=${relative(process.cwd(), copy)}`,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const before = new Set(readdirSync("migrations"));
  const pending = readdirSync(copy).filter((file) => !before.has(file));
  if (pending.length > 0) failure = "El esquema cambió y falta su migración.";
  else if (status !== 0 || !stdout.includes("No schema changes")) failure = `${stdout}\n${stderr}`;
} finally {
  rmSync(copy, { recursive: true, force: true });
}

if (failure) {
  console.error(`${failure}\nCorre \`pnpm db:generate\` y guarda la migración.`);
  process.exit(1);
}
console.log("El esquema y las migraciones coinciden.");
