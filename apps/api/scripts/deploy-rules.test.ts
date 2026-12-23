import { expect, test } from "vite-plus/test";
import {
  checkProblem,
  isServing,
  isTransientFailure,
  publishedOrigin,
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
