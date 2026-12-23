import { resolveFolder } from "./folder.ts";
import { simulate } from "./simulate.ts";

try {
  const folder = process.argv[2];
  if (!folder) throw new Error("Uso: pnpm import:check <carpeta>");
  await simulate(resolveFolder(folder));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
