// Publica una versión en producción: espera la CI, sube el tag y despliega.
// Uso: pnpm release vMAYOR.MENOR.PARCHE
//   El tag se sube al final, cuando ya nada impide desplegar: uno publicado no se mueve, y con la CI en rojo ese número se
//   perdería. Si el despliegue falla después, repetir el mismo comando lo retoma.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { releaseProblem } from "./deploy-rules.ts";
import { read, readOriginTags, requireCleanTree, requireMain } from "./origin.ts";

const here = import.meta.dirname;

function run(problem: string, script: string, ...args: string[]): void {
  const { status } = spawnSync(process.execPath, [script, ...args], { stdio: "inherit" });
  if (status !== 0) throw new Error(problem);
}

/** Comprueba que esa versión se puede publicar desde aquí y devuelve su commit. */
function requireReleasable(version: string): string {
  requireCleanTree();
  const commit = requireMain();
  const problem = releaseProblem(version, readOriginTags());
  if (problem) throw new Error(problem);
  return commit;
}

function main() {
  const version = process.argv[2] ?? "";
  const commit = requireReleasable(version);
  run(
    `No se publicó ${version}: la CI de su commit no está en verde. No se creó el tag.`,
    resolve(here, "../../../scripts/ci-wait.mjs"),
    commit,
  );
  // La CI tarda minutos: mientras, pudo entrar otro commit a `main`.
  if (requireReleasable(version) !== commit) {
    throw new Error("El commit cambió mientras corría la CI. No se creó el tag: vuelve a empezar.");
  }
  // Directo a `origin`, sin un tag local que se quede si el push falla. Si ya estaba en este commit, no hace nada.
  read("git", "push", "--quiet", "origin", `${commit}:refs/tags/${version}`);
  run(
    `El tag ${version} ya está en \`origin\`, pero el despliegue no terminó: revisa el error de arriba.`,
    resolve(here, "deploy.ts"),
    "production",
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
