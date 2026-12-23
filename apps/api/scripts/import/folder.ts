import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { CSV_TYPES, csvFile, type ImportSource } from "./plan.ts";

/** pnpm corre el programa dentro de `apps/api`; una ruta relativa parte de donde se escribió. */
export const resolveFolder = (folder: string) => resolve(process.env.INIT_CWD ?? ".", folder);

export function readFolder(folder: string): ImportSource {
  if (!existsSync(join(folder, "config.json"))) throw new Error(`No existe ${folder}/config.json.`);
  const read = (file: string) =>
    existsSync(join(folder, file)) ? readFileSync(join(folder, file), "utf8") : undefined;
  const years = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map(({ name }) => name)
    .toSorted();
  return {
    config: read("config.json") ?? "",
    templates: read("plantillas.json"),
    years: years.map((year) => ({
      year,
      files: Object.fromEntries(CSV_TYPES.map((type) => [type, read(csvFile(year, type))])),
    })),
  };
}
