import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { readBookmark, restoreCommand } from "./d1.ts";
import {
  checkProblem,
  isServing,
  isTransientFailure,
  publishedOrigin,
  tagProblem,
  versionOf,
  type CheckRun,
} from "./deploy-rules.ts";

const ATTEMPTS = 3;
const RETRY_MS = 3_000;
const HEALTH_MS = 60_000;

const read = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: "utf8" }).trim();

/** Corre Wrangler a la vista; stderr además se copia, para reconocer los errores pasajeros. */
function wrangler(
  args: string[],
  { env, stdin = "inherit" }: { env?: NodeJS.ProcessEnv; stdin?: "inherit" | "ignore" } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("wrangler", args, {
      env: { ...process.env, ...env },
      stdio: [stdin, "inherit", "pipe"],
    });
    let errors = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      errors += chunk;
      process.stderr.write(chunk);
    });
    child.on("error", reject);
    child.on("close", (status) => {
      if (status === 0) resolve();
      else reject(new Error(`Falló \`wrangler ${args.join(" ")}\`.`, { cause: errors }));
    });
  });
}

async function retrying<T>(action: () => T | Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const output = error instanceof Error ? `${error.message}\n${String(error.cause)}` : "";
      if (attempt === ATTEMPTS || !isTransientFailure(output)) throw error;
      console.error(`Error pasajero de Cloudflare (7403). Intento ${attempt + 1} de ${ATTEMPTS}…`);
      await sleep(RETRY_MS);
    }
  }
}

/** Producción solo recibe lo que está en `main` y ya pasó la CI. */
function requireCheckedMain(): void {
  read("git", "fetch", "--quiet", "origin", "main");
  const head = read("git", "rev-parse", "HEAD");
  if (head !== read("git", "rev-parse", "origin/main")) {
    throw new Error("Producción se despliega desde `origin/main`, y este commit no es ese.");
  }
  const path = `repos/{owner}/{repo}/commits/${head}/check-runs?check_name=check`;
  const { check_runs: runs } = JSON.parse(read("gh", "api", path)) as { check_runs: CheckRun[] };
  const problem = checkProblem(runs);
  if (problem) throw new Error(`No se desplegó: el check \`check\` de ${head} ${problem}`);
}

/**
 * La versión de HEAD según los tags de `origin`. Se traen aparte de los locales: uno que solo existe aquí no cuenta, y uno
 * local con el mismo nombre no estorba.
 */
function readVersion(): string | undefined {
  const refs = "refs/origin-tags";
  read("git", "fetch", "--quiet", "--prune", "--no-tags", "origin", `+refs/tags/*:${refs}/*`);
  const format = "%(refname:lstrip=2) %(ahead-behind:HEAD)";
  return versionOf(read("git", "for-each-ref", "--merged", "HEAD", `--format=${format}`, refs));
}

/** Publica y devuelve la dirección, que Wrangler arma con la configuración del ambiente. */
async function publish(
  environment: string,
  commit: string,
  version: string | undefined,
): Promise<string | undefined> {
  const vars = [`COMMIT_SHA:${commit}`, ...(version ? [`APP_VERSION:${version}`] : [])];
  const dir = mkdtempSync(join(tmpdir(), "deploy-"));
  try {
    const file = join(dir, "output.ndjson");
    await retrying(() =>
      wrangler(["deploy", "--env", environment, ...vars.flatMap((value) => ["--var", value])], {
        env: { WRANGLER_OUTPUT_FILE_PATH: file },
      }),
    );
    return existsSync(file) ? publishedOrigin(readFileSync(file, "utf8")) : undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function waitForHealth(url: string, expected: { environment: string; commit: string }) {
  const deadline = Date.now() + HEALTH_MS;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      last = await response.text();
      if (isServing(JSON.parse(last), expected)) return;
    } catch (error) {
      last ||= String(error);
    }
    await sleep(2_000);
  }
  throw new Error(
    `El Worker ya se publicó, pero ${url} no respondió con ${expected.commit} en ${HEALTH_MS / 1000} s.\n` +
      `Última respuesta: ${last.slice(0, 200)}\n` +
      "Revisa https://www.cloudflarestatus.com y vuelve a abrir esa dirección. Volver a desplegar no lo arregla.",
  );
}

async function main() {
  const environment = process.argv[2];
  if (environment !== "staging" && environment !== "production") {
    throw new Error("Uso: pnpm deploy:staging | pnpm deploy:production");
  }
  if (read("git", "status", "--porcelain")) {
    throw new Error("Hay cambios sin guardar: el commit publicado no diría lo que corre.");
  }
  if (environment === "production") requireCheckedMain();
  const commit = read("git", "rev-parse", "--short", "HEAD");
  const version = readVersion();
  const problem = environment === "production" ? tagProblem(version) : undefined;
  if (problem) throw new Error(`No se desplegó: ${commit} ${problem}`);

  execFileSync("pnpm", ["--workspace-root", "build"], {
    stdio: "inherit",
    // La web los graba (`release.ts`): dice lo que corre en el teléfono, no lo que ya publicó el servidor.
    env: {
      ...process.env,
      VITE_APP_ENVIRONMENT: environment,
      VITE_APP_COMMIT: commit,
      VITE_APP_VERSION: version ?? "",
    },
  });

  const bookmark = await retrying(() => readBookmark(environment));
  console.log(
    `Marcador de D1 antes de migrar: ${bookmark}\nPara regresar la base a como está ahora:\n  ${restoreCommand(environment, bookmark)}`,
  );
  // Sin stdin no pregunta: con un «no», Wrangler termina en 0 y se publicaría código sobre una base sin migrar.
  await retrying(() =>
    wrangler(["d1", "migrations", "apply", "DB", "--env", environment, "--remote"], {
      stdin: "ignore",
    }),
  );

  const origin = await publish(environment, commit, version);
  if (!origin) throw new Error("Wrangler no dijo dónde publicó: revisa arriba si se canceló.");
  const url = `${origin}/health`;
  console.log(`Esperando a que ${url} responda con ${commit}…`);
  await waitForHealth(url, { environment, commit });
  console.log(`Publicado en ${environment}: ${version ? `${version}, ` : ""}${commit}.`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
