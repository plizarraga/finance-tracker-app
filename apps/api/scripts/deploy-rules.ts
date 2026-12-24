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

/** Un tag de versión, con los commits que le faltan de HEAD y los que HEAD lleva después de él. */
const VERSION = /^(v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)) \d+ (\d+)$/;

/**
 * La versión de HEAD, de las líneas `<tag> <atrás> <adelante>` de sus tags y los de sus commits anteriores: «v1.0.0» si
 * tiene su tag, «v1.0.0+3» si lleva 3 commits desde el último. Entre varios vale el mayor; los de otra forma no cuentan.
 */
export function versionOf(tags: string): string | undefined {
  const versions = tags
    .split("\n")
    .flatMap((line) => {
      const [, tag, ahead] = VERSION.exec(line) ?? [];
      return tag && ahead ? [{ tag, ahead }] : [];
    })
    .sort((a, b) => a.tag.localeCompare(b.tag, "en", { numeric: true }));
  const own = versions.findLast(({ ahead }) => ahead === "0");
  if (own) return own.tag;
  const last = versions.at(-1);
  return last && `${last.tag}+${last.ahead}`;
}

/** Por qué no se puede publicar esa versión en producción; `undefined` si es la de un tag. */
export function tagProblem(version: string | undefined): string | undefined {
  if (version && !version.includes("+")) return undefined;
  const last = version ? `La última es ${version.split("+")[0]}.` : "Todavía no hay ninguna.";
  return (
    `no tiene en \`origin\` un tag de versión. ${last}\n` +
    "Elige el número (README, «Publicar una versión») y créalo:\n" +
    "  git tag vMAYOR.MENOR.PARCHE origin/main\n" +
    "  git push origin vMAYOR.MENOR.PARCHE"
  );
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
