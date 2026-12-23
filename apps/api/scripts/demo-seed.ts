import { localDate } from "contract";
import { executeFile, queryNumbers, TARGETS } from "./d1.ts";
import { blockersSql, buildDemoSql } from "./demo-sql.ts";

const USAGE = "Uso: pnpm demo:seed local|staging";

function main() {
  const name = process.argv[2] ?? "";
  if (name === "production") throw new Error(`Producción solo lleva datos reales. ${USAGE}`);
  const target = TARGETS[name];
  if (!target) throw new Error(USAGE);

  const { users, movements, names } = queryNumbers(target, blockersSql(), [
    "users",
    "movements",
    "names",
  ]);
  if (users !== 1) {
    throw new Error(`Debe haber un solo usuario y hay ${users}. Créalo con pnpm user:create.`);
  }
  if (movements > 0) {
    throw new Error(`Hay ${movements} movimientos que no son de prueba. No se hizo nada.`);
  }
  if (names > 0) {
    throw new Error("Ya hay cuentas o categorías con los nombres de prueba. No se hizo nada.");
  }

  const count = () => queryNumbers(target, "SELECT COUNT(*) AS n FROM movements", ["n"]).n;
  const before = count();
  executeFile(target, buildDemoSql(localDate(new Date())));
  const after = count();
  if (after === 0) throw new Error("Los datos de prueba no quedaron guardados.");
  console.log(`Datos de prueba en ${name}: ${after} movimientos, ${after - before} nuevos.`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
