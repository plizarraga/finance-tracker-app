import { expect, test } from "vite-plus/test";
import {
  checkProblem,
  isServing,
  isTransientFailure,
  publishedOrigin,
  releaseProblem,
  tagProblem,
  versionOf,
  type CheckRun,
} from "./deploy-rules.ts";

const wranglerError = (code: number) =>
  `✘ [ERROR] A request to the Cloudflare API (/accounts/abc/d1/database) failed.\n\n  Not authorized [code: ${code}]\n`;

test.each([
  ["sí se reintenta el 7403", wranglerError(7403), true],
  ["no se reintenta otro error", wranglerError(10000), false],
  ["no se reintenta un 7403 que no es un código", "Se aplicaron 7403 renglones", false],
])("de lo que responde Wrangler, %s", (_, output, expected) => {
  const retry = isTransientFailure(output);

  expect(retry).toBe(expected);
});

const done = (conclusion: string): CheckRun => ({ status: "completed", conclusion });
const running: CheckRun = { status: "in_progress", conclusion: null };

test("con el check en success se puede desplegar", () => {
  const problem = checkProblem([done("success")]);

  expect(problem).toBeUndefined();
});

test.each<[string, CheckRun[], string]>([
  ["no existe", [], "todavía no existe"],
  ["sigue corriendo", [running], "sigue corriendo"],
  ["falló", [done("failure")], "terminó en «failure»"],
  ["se canceló", [done("cancelled")], "terminó en «cancelled»"],
  ["pasó en una corrida y en otra sigue", [done("success"), running], "sigue corriendo"],
  ["pasó en una corrida y en otra falló", [done("success"), done("failure")], "«failure»"],
])("no se puede desplegar si el check %s, y dice por qué", (_, runs, reason) => {
  const problem = checkProblem(runs);

  expect(problem).toContain(reason);
});

const SESSION = '{"type":"wrangler-session","version":1}';

test.each([
  ["workers.dev", "https://app.ejemplo.workers.dev", "https://app.ejemplo.workers.dev"],
  ["un dominio propio", "app.ejemplo.com (custom domain)", "https://app.ejemplo.com"],
  [
    "un dominio propio con su zona",
    "app.ejemplo.com (custom domain - zone name: ejemplo.com)",
    "https://app.ejemplo.com",
  ],
])("la dirección publicada sale de lo que Wrangler anota al publicar en %s", (_, target, url) => {
  const deploy = JSON.stringify({ type: "deploy", targets: ["schedule: 0 0 * * *", target] });

  const origin = publishedOrigin(`${SESSION}\n${deploy}\n`);

  expect(origin).toBe(url);
});

test.each([
  ["solo hay una sesión", `${SESSION}\n`],
  ["no hay nada anotado", ""],
])("sin publicación no hay dirección: %s", (_, notes) => {
  const origin = publishedOrigin(notes);

  expect(origin).toBeUndefined();
});

const EXPECTED = { environment: "staging", commit: "abc1234" };

test.each([
  ["coincide con el mismo ambiente y commit", { status: "ok", ...EXPECTED }, true],
  ["no coincide con otro commit", { ...EXPECTED, commit: "0000000" }, false],
  ["no coincide con otro ambiente", { ...EXPECTED, environment: "production" }, false],
  ["no coincide sin respuesta", null, false],
])("/health %s", (_, health, expected) => {
  const serving = isServing(health, EXPECTED);

  expect(serving).toBe(expected);
});

test.each([
  ["la del tag del commit", "v1.0.0 0 0", "v1.0.0"],
  ["la última y cuántos commits lleva desde ella", "v1.0.0 0 5\nv1.1.0 0 3", "v1.1.0+3"],
  ["la mayor si el commit tiene varias", "v1.9.0 0 0\nv1.10.0 0 0\nv1.2.0 0 0", "v1.10.0"],
  ["la del commit aunque antes haya una mayor", "v1.0.1 0 0\nv2.0.0 0 4", "v1.0.1"],
])("la versión es %s", (_, tags, expected) => {
  const version = versionOf(tags);

  expect(version).toBe(expected);
});

test.each([
  ["no hay ninguno", ""],
  ["le falta el parche", "v1.0 0 0"],
  ["no empieza con v", "1.0.0 0 0"],
  ["es una versión previa", "v1.0.0-beta 0 0"],
  ["lleva ceros de más", "v01.0.0 0 0"],
  ["es otra cosa", "respaldo 0 0"],
])("un tag de otra forma no es una versión: %s", (_, tags) => {
  const version = versionOf(tags);

  expect(version).toBeUndefined();
});

test("un commit con su versión se puede publicar en producción", () => {
  const problem = tagProblem("v1.0.0");

  expect(problem).toBeUndefined();
});

test.each([
  ["no hay ninguna versión", undefined, "Todavía no hay ninguna"],
  ["el commit lleva cambios desde la última", "v1.0.0+3", "La última es v1.0.0"],
])("producción rechaza si %s, y dice cómo crear el tag", (_, version, last) => {
  const problem = tagProblem(version);

  expect(problem).toContain(last);
  expect(problem).toContain("pnpm release vMAYOR.MENOR.PARCHE");
});

test.each([
  ["es la primera", "v1.0.0", ""],
  ["es mayor que la última, comparada como número", "v1.10.0", "v1.9.0 0 3\nv1.2.0 0 8"],
  ["ya está en este commit, para retomar un despliegue", "v1.1.0", "v1.0.0 0 3\nv1.1.0 0 0"],
])("una versión se puede publicar si %s", (_, version, tags) => {
  const problem = releaseProblem(version, tags);

  expect(problem).toBeUndefined();
});

test.each([
  ["no se dice cuál", "", "", "Uso: pnpm release"],
  ["no tiene la forma de una versión", "1.2.0", "v1.1.0 0 3", "Uso: pnpm release"],
  ["ya está en un commit anterior", "v1.1.0", "v1.1.0 0 3", "la última es v1.1.0"],
  ["ya está en un commit de otra rama", "v1.1.0", "v1.1.0 2 0", "la última es v1.1.0"],
  ["es menor que la última", "v1.0.1", "v1.0.0 0 5\nv1.1.0 0 3", "la última es v1.1.0"],
])("una versión no se puede publicar si %s, y dice por qué", (_, version, tags, reason) => {
  const problem = releaseProblem(version, tags);

  expect(problem).toContain(reason);
});
