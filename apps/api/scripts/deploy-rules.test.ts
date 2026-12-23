import { describe, expect, test } from "vite-plus/test";
import {
  checkProblem,
  isServing,
  isTransientFailure,
  publishedOrigin,
  type CheckRun,
} from "./deploy-rules.ts";

describe("qué error de Wrangler se reintenta", () => {
  test("solo el 7403", () => {
    const output = (code: number) =>
      `✘ [ERROR] A request to the Cloudflare API (/accounts/abc/d1/database) failed.\n\n  Not authorized [code: ${code}]\n`;
    expect(isTransientFailure(output(7403))).toBe(true);
    expect(isTransientFailure(output(10000))).toBe(false);
    expect(isTransientFailure("Se aplicaron 7403 renglones")).toBe(false);
  });
});

describe("qué dice el check del commit", () => {
  const done = (conclusion: string): CheckRun => ({ status: "completed", conclusion });
  const running: CheckRun = { status: "in_progress", conclusion: null };

  test("en success se puede desplegar", () => {
    expect(checkProblem([done("success")])).toBeUndefined();
  });

  test("distingue que no exista, que siga corriendo y que no haya pasado", () => {
    expect(checkProblem([])).toContain("todavía no existe");
    expect(checkProblem([running])).toContain("sigue corriendo");
    expect(checkProblem([done("failure")])).toContain("terminó en «failure»");
    expect(checkProblem([done("cancelled")])).toContain("terminó en «cancelled»");
  });

  test("con varias corridas, tienen que pasar todas", () => {
    expect(checkProblem([done("success"), running])).toContain("sigue corriendo");
    expect(checkProblem([done("success"), done("failure")])).toContain("«failure»");
  });
});

describe("dónde quedó publicado", () => {
  const session = '{"type":"wrangler-session","version":1}';

  test("sale de lo que Wrangler anota al publicar", () => {
    const deploy =
      '{"type":"deploy","version":1,"targets":["schedule: 0 0 * * *","https://app.ejemplo.workers.dev"]}';
    expect(publishedOrigin(`${session}\n${deploy}\n`)).toBe("https://app.ejemplo.workers.dev");
  });

  test("sin publicación no hay dirección", () => {
    expect(publishedOrigin(`${session}\n`)).toBeUndefined();
    expect(publishedOrigin("")).toBeUndefined();
  });
});

test("/health coincide solo con el mismo ambiente y el mismo commit", () => {
  const expected = { environment: "staging", commit: "abc1234" };
  expect(isServing({ status: "ok", ...expected }, expected)).toBe(true);
  expect(isServing({ ...expected, commit: "0000000" }, expected)).toBe(false);
  expect(isServing({ ...expected, environment: "production" }, expected)).toBe(false);
  expect(isServing(null, expected)).toBe(false);
});
