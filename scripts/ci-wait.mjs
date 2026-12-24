// Espera a que termine la CI de un PR o de un commit y dice en pocas líneas cómo quedó.
// Uso: pnpm ci:wait <PR | commit> [--minutos <n>]
//   Hasta 6 dígitos es un PR y espera el commit que es su punta al empezar. Lo demás es un commit: un SHA de 7 a 40, o algo
//   que git resuelva (`HEAD`, `origin/main`). Un SHA corto de puros dígitos tiene 7 o más, así que cuenta como commit.
//   `--minutos` es el tope de la espera; por defecto, 30.
// Códigos: 0, verde; 1, no pasó o se canceló; 2, se agotó el tiempo; 3, no se pudo saber (argumento, `gh` o sin corrida).
// Consulta con `gh api` porque `gh pr checks` sale con 8 si algo sigue pendiente y `gh run watch` se corta solo.
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import {
  describeGreen,
  describeRed,
  describeTimeout,
  failedJobsOf,
  isPermanentError,
  parseMinutes,
  parseTarget,
  resultOf,
  wasSuperseded,
} from "./ci-rules.mjs";

const USAGE = `uso: pnpm ci:wait <PR | commit> [--minutos <n>]
  <PR>: hasta 6 dígitos. <commit>: un SHA de 7 a 40, HEAD, origin/main…`;
const EXIT = { green: 0, red: 1, timeout: 2, unknown: 3 };
const POLL_MS = 12_000;
/** Lo que GitHub puede tardar en crear la corrida después del push. */
const APPEAR_MS = 120_000;
const MAX_FAILURES = 5;
const REPO = "repos/{owner}/{repo}";

/** Un final que ya trae su explicación. */
class Stop extends Error {}

/** `stderr` se captura para que los avisos de `gh` no lleguen a la salida; el límite evita que una consulta colgada detenga todo. */
const run = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
    maxBuffer: 16 * 1024 * 1024,
  });

/** Una consulta a GitHub. Un error pasajero se reintenta; varios seguidos, o uno que no se arregla solo, terminan. */
const api = async (path) => {
  for (let failures = 1; ; failures++) {
    try {
      return JSON.parse(run("gh", ["api", `${REPO}/${path}`]));
    } catch (error) {
      // `gh` mezcla avisos con el error en `stderr`.
      const output = error.stderr?.trim() || error.message;
      const reason = output.split("\n").find((line) => /^(gh: |error)/.test(line)) ?? output;
      if (error.code === "ENOENT" || isPermanentError(reason) || failures === MAX_FAILURES)
        throw new Stop(`GitHub no respondió bien: ${reason}`, { cause: error });
      await sleep(POLL_MS);
    }
  }
};

/** Lo que solo agrega detalle: si no se puede leer, el resultado se da sin él. */
const optional = async (path) => {
  try {
    return await api(path);
  } catch {
    return undefined;
  }
};

const resolveCommit = async (ref) => {
  try {
    const args = ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`];
    return run("git", args).trim();
  } catch {
    // Un SHA que no se ha traído a este clon.
    if (/^[0-9a-f]{7,40}$/i.test(ref)) return (await api(`commits/${ref}`)).sha;
    throw new Stop(`«${ref}» no es un PR ni un commit.\n${USAGE}`);
  }
};

/** Las corridas del commit, cada una con los jobs de su último intento. */
const readRuns = async (sha) => {
  const { workflow_runs: runs } = await api(
    `actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=100`,
  );
  return Promise.all(
    runs.map(async (item) => {
      const path = `actions/runs/${item.id}/attempts/${item.run_attempt}/jobs?per_page=100`;
      return { ...item, jobs: (await api(path)).jobs };
    }),
  );
};

/** Agrega lo que explica el rojo: las anotaciones de los jobs que no pasaron y los artefactos del último intento. */
const addDetails = async (runs) => {
  for (const job of failedJobsOf(runs))
    job.annotations = (await optional(`check-runs/${job.id}/annotations?per_page=100`)) ?? [];
  for (const item of runs) {
    const found = await optional(`actions/runs/${item.id}/artifacts?per_page=100`);
    item.artifacts = (found?.artifacts ?? []).filter(
      ({ expired, created_at: at }) =>
        !expired && Date.parse(at) >= Date.parse(item.run_started_at),
    );
  }
};

/** Si la cancelaron antes de que empezara un job no hay anotación: se nota en que el PR ya tiene otra punta. */
const hasNewerPush = async (runs, sha, pr) => {
  if (wasSuperseded(runs)) return true;
  if (!pr || !runs.some(({ conclusion }) => conclusion === "cancelled")) return false;
  const current = await optional(`pulls/${pr}`);
  return current !== undefined && current.head.sha !== sha;
};

const wait = async ({ pr, ref }, minutes) => {
  const start = Date.now();
  const deadline = start + minutes * 60_000;
  const sha = pr ? (await api(`pulls/${pr}`)).head.sha : await resolveCommit(ref);
  const name = `${sha.slice(0, 7)}${pr ? ` (PR ${pr})` : ""}`;

  for (let announced = false; ;) {
    const runs = await readRuns(sha);
    if (runs.length && !announced) {
      console.log(`CI de ${name}: ${runs.map((item) => item.html_url).join(" ")}`);
      announced = true;
    }
    const result = runs.length ? resultOf(runs) : "pending";
    if (result === "green") {
      console.log(describeGreen(runs));
      return EXIT.green;
    }
    if (result === "red") {
      await addDetails(runs);
      const superseded = await hasNewerPush(runs, sha, pr);
      console.log(describeRed(runs, { superseded, pr }));
      return EXIT.red;
    }
    const limit = runs.length ? deadline : Math.min(deadline, start + APPEAR_MS);
    const left = limit - Date.now();
    if (left <= 0) {
      if (runs.length) {
        console.log(describeTimeout(runs, minutes));
        return EXIT.timeout;
      }
      throw new Stop(
        `No hay CI de ${name}. Solo corre en \`main\` y en la punta de un PR: revisa que el commit esté en GitHub y que el PR no tenga conflictos.`,
      );
    }
    await sleep(Math.min(POLL_MS, left));
  }
};

const readArguments = () => {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { minutos: { type: "string" } },
    });
    const minutes = parseMinutes(values.minutos);
    if (positionals.length !== 1 || !positionals[0] || !minutes) return undefined;
    return { target: parseTarget(positionals[0]), minutes };
  } catch {
    return undefined;
  }
};

const args = readArguments();
try {
  if (!args) throw new Stop(USAGE);
  process.exitCode = await wait(args.target, args.minutes);
} catch (error) {
  console.error(error instanceof Stop ? error.message : error);
  process.exitCode = EXIT.unknown;
}
