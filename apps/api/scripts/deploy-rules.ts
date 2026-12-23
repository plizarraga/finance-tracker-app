// Las decisiones de `deploy.ts`, sin procesos ni red.

/** Lo que interesa de cada `check-run` de GitHub. */
export type CheckRun = { status: string; conclusion: string | null };

/** Cloudflare a veces responde 7403 aunque el permiso exista; al repetir, pasa. */
export const isTransientFailure = (output: string) => output.includes("[code: 7403]");

/** Por qué no se puede desplegar con ese check; `undefined` si pasó. */
export function checkProblem(runs: CheckRun[]): string | undefined {
  if (runs.length === 0) {
    return "todavía no existe: la CI no ha empezado o no han terminado sus otros jobs.";
  }
  if (runs.some((run) => run.status !== "completed")) return "sigue corriendo.";
  const failed = runs.find((run) => run.conclusion !== "success");
  return failed && `terminó en «${failed.conclusion}».`;
}

/**
 * La dirección del Worker, de las líneas JSON que Wrangler deja en `WRANGLER_OUTPUT_FILE_PATH`. Un dominio
 * propio viene sin `https://` y con «(custom domain…)» detrás.
 */
export function publishedOrigin(output: string): string | undefined {
  const targets = output
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; targets?: string[] })
    .findLast((entry) => entry.type === "deploy")?.targets;
  for (const target of targets ?? []) {
    if (target.startsWith("https://")) return target;
    const domain = /^(\S+) \(custom domain/.exec(target)?.[1];
    if (domain) return `https://${domain}`;
  }
  return undefined;
}

/** Si `/health` ya responde con lo que se acaba de publicar. */
export function isServing(body: unknown, expected: { environment: string; commit: string }) {
  const { environment, commit } = (body ?? {}) as Record<string, unknown>;
  return environment === expected.environment && commit === expected.commit;
}
