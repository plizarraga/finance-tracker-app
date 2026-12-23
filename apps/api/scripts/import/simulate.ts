import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { withMemoryD1 } from "../memory-d1.ts";
import { readFolder } from "./folder.ts";
import { measure } from "./measure.ts";
import { buildPlan } from "./plan.ts";
import { renderFailure, renderReport, reviewPlan, summarize } from "./report.ts";
import { importData } from "./write.ts";

/** Importa en una base que vive solo en memoria, escribe `reporte.md` y falla si algo no cuadra. */
export async function simulate(folder: string) {
  const report = join(folder, "reporte.md");
  const { plan, errors } = buildPlan(readFolder(folder));
  if (!plan) {
    writeFileSync(report, renderFailure(errors));
    throw new Error(`La entrada tiene errores:\n${errors.map((e) => `- ${e}`).join("\n")}`);
  }
  const measured = await withMemoryD1(async (db, userId) => {
    await importData(db, userId, plan.data);
    return measure(db, userId, plan.years);
  });
  writeFileSync(report, renderReport(plan, measured));
  console.log(`${summarize(plan, measured)}\nReporte: ${report}`);
  if (reviewPlan(plan, measured).errors.length > 0)
    throw new Error("No cuadra: no se puede importar.");
  return { plan, measured };
}
