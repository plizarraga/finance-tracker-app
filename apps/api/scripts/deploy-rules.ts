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

const compareVersions = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** Las versiones entre esas líneas, de menor a mayor. */
const versionsIn = (tags: string) =>
  tags
    .split("\n")
    .flatMap((line) => {
      const [, tag, ahead] = VERSION.exec(line) ?? [];
      return tag && ahead ? [{ tag, ahead }] : [];
    })
    .sort((a, b) => compareVersions(a.tag, b.tag));

/**
 * La versión de HEAD, de las líneas `<tag> <atrás> <adelante>` de sus tags y los de sus commits anteriores: «v1.0.0» si
 * tiene su tag, «v1.0.0+3» si lleva 3 commits desde el último. Entre varios vale el mayor; los de otra forma no cuentan.
 */
export function versionOf(tags: string): string | undefined {
  const versions = versionsIn(tags);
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
    "Elige el número (README, «Publicar una versión») y publícala:\n" +
    "  pnpm release vMAYOR.MENOR.PARCHE"
  );
}

/**
 * Por qué no se puede publicar HEAD como `version`, con las líneas de todos los tags de `origin`; `undefined` si se puede.
 * La que ya está en HEAD sí vale: es retomar un despliegue que no terminó.
 */
export function releaseProblem(version: string, tags: string): string | undefined {
  if (!VERSION.test(`${version} 0 0`))
    return "Uso: pnpm release vMAYOR.MENOR.PARCHE (README, «Publicar una versión»)";
  const newest = versionsIn(tags).at(-1)?.tag;
  if (!newest || compareVersions(version, newest) > 0) return undefined;
  if (version === newest && tags.split("\n").includes(`${version} 0 0`)) return undefined;
  return `No se publicó ${version}: la última es ${newest}, y la nueva debe ser mayor.`;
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
