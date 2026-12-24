import { describe, expect, test } from "vite-plus/test";
import {
  describeGreen,
  describeRed,
  describeTimeout,
  isPermanentError,
  parseMinutes,
  parseTarget,
  resultOf,
  wasSuperseded,
} from "./ci-rules.mjs";

const job = (name, conclusion, more = {}) => ({
  id: 7,
  name,
  status: "completed",
  conclusion,
  started_at: "2027-01-05T10:00:00Z",
  completed_at: "2027-01-05T10:01:05Z",
  steps: [],
  annotations: [],
  ...more,
});
const running = (name, status = "in_progress") => job(name, null, { status, completed_at: null });
const brokenAt = (name, conclusion) => ({
  steps: [
    { name: "Set up job", conclusion: "success" },
    { name, conclusion },
    { name: "Subir la traza", conclusion: "skipped" },
  ],
});
const annotation = (message, more = {}) => ({
  annotation_level: "failure",
  path: ".github",
  start_line: 1,
  title: "",
  message,
  ...more,
});
const ci = (jobs, more = {}) => ({
  id: 123,
  status: "completed",
  conclusion: "failure",
  jobs,
  artifacts: [],
  ...more,
});
const active = (jobs) => ci(jobs, { status: "in_progress", conclusion: null });

const SUPERSEDED = annotation(
  "Canceling since a higher priority waiting request for CI-feat/x exists",
);

describe("el argumento", () => {
  test.each([
    ["61", { pr: 61 }],
    ["999999", { pr: 999999 }],
    ["1234567", { ref: "1234567" }],
    ["59ee44f", { ref: "59ee44f" }],
    ["origin/main", { ref: "origin/main" }],
  ])("«%s» se entiende", (argument, expected) => {
    expect(parseTarget(argument)).toEqual(expected);
  });

  test.each([
    [undefined, 30],
    ["5", 5],
    ["0.5", 0.5],
    ["0", undefined],
    ["-1", undefined],
    ["diez", undefined],
  ])("--minutos %s da %s", (value, expected) => {
    expect(parseMinutes(value)).toBe(expected);
  });
});

describe("el resultado", () => {
  test.each([
    ["verde si `check` pasó", [active([job("e2e", "success"), job("check", "success")])], "green"],
    ["rojo si `check` falló", [ci([job("e2e", "failure"), job("check", "failure")])], "red"],
    [
      "pendiente si otro job sigue, aunque ya haya uno fallido",
      [active([job("static", "failure"), running("e2e")])],
      "pending",
    ],
    [
      "rojo sin esperar a `check` si los demás terminaron y uno falló",
      [active([job("static", "failure"), job("e2e", "success"), running("check", "queued")])],
      "red",
    ],
    ["pendiente si todos pasaron y falta `check`", [active([job("e2e", "success")])], "pending"],
    ["pendiente si todavía no hay jobs", [active([])], "pending"],
    ["rojo si la corrida terminó sin llegar a `check`", [ci([])], "red"],
    [
      "pendiente si una corrida del commit pasó y otra sigue",
      [ci([job("check", "success")]), active([running("e2e")])],
      "pending",
    ],
    [
      "rojo si una corrida del commit pasó y otra no",
      [ci([job("check", "success")]), ci([job("check", "failure")])],
      "red",
    ],
  ])("es %s", (_, runs, expected) => {
    expect(resultOf(runs)).toBe(expected);
  });
});

test("en verde da una línea por job con su duración", () => {
  const text = describeGreen([
    ci([job("static", "success"), job("test-api (1)", "success"), job("check", "success")]),
  ]);

  expect(text).toBe(
    ["Verde", "  static        1m 05s", "  test-api (1)  1m 05s", "  check         1m 05s"].join(
      "\n",
    ),
  );
});

describe("en rojo", () => {
  const describeJob = (conclusion, annotations, more) =>
    describeRed([ci([job("e2e", conclusion, { annotations, ...more }), job("check", "failure")])]);

  test("dice qué job falló, en qué paso, qué pruebas y cómo repetirlo", () => {
    const text = describeJob(
      "failure",
      [
        annotation("Process completed with exit code 1."),
        annotation("  1 failed", { annotation_level: "notice", title: "Playwright Run Summary" }),
        annotation("  1) …", {
          path: "e2e/month.spec.ts",
          title: "[app] › month.spec.ts:9:5 › cabe",
        }),
      ],
      brokenAt("Run pnpm test:e2e", "failure"),
    );

    expect(text).toBe(
      [
        "Rojo",
        "  e2e: falló en «Run pnpm test:e2e» (1m 05s)",
        "    [app] › month.spec.ts:9:5 › cabe",
        "    Log: gh run view --job 7 --log-failed",
        "Repetir solo lo fallado: gh run rerun 123 --failed",
      ].join("\n"),
    );
  });

  test("un error sin título sale con su archivo y su línea", () => {
    const text = describeJob("failure", [
      annotation("No existe «x».\nMás detalle", { path: "apps/web/src/a.ts", start_line: 4 }),
    ]);

    expect(text).toContain("    apps/web/src/a.ts:4 No existe «x».\n");
    expect(text).not.toContain("Más detalle");
  });

  test("con muchas fallas da diez y avisa que el log puede traer más", () => {
    const text = describeJob(
      "failure",
      Array.from({ length: 12 }, (_, i) => annotation("", { path: "a.ts", title: `prueba ${i}.` })),
    );

    expect(text).toContain("prueba 9.");
    expect(text).not.toContain("prueba 10.");
    expect(text).toContain("puede haber más");
  });

  test.each([
    [
      "el job",
      "cancelled",
      "The job has exceeded the maximum execution time of 10m0s",
      "se cortó por tiempo (límite: 10m0s)",
    ],
    [
      "el paso",
      "failure",
      "The action 'Run pnpm test:e2e' has timed out after 12 minutes.",
      "se cortó por tiempo (límite: 12 min)",
    ],
  ])("distingue que venció el límite de %s", (_, conclusion, message, expected) => {
    const text = describeJob(conclusion, [
      annotation(message),
      annotation("The operation was canceled."),
    ]);

    expect(text).toContain(`e2e: ${expected}`);
  });

  test("el log de un job cortado se pide entero, porque `--log-failed` sale vacío", () => {
    const text = describeJob("cancelled", [
      annotation("The job has exceeded the maximum execution time of 10m0s"),
    ]);

    expect(text).toMatch(/gh run view --job 7 --log$/m);
  });

  test("un job cancelado no se reporta como falla", () => {
    const text = describeJob("cancelled", [annotation("The operation was canceled.")]);

    expect(text).toContain("e2e: se canceló");
    expect(text).not.toContain("falló");
  });

  test("da el comando para bajar el artefacto con la traza", () => {
    const run = ci([job("e2e", "failure")], { artifacts: [{ name: "e2e-test-results-1" }] });

    expect(describeRed([run])).toContain("gh run download 123 -n e2e-test-results-1");
  });

  test("si `check` no ha terminado, avisa que todavía no se puede repetir", () => {
    const text = describeRed([active([job("static", "failure"), job("e2e", "success")])]);

    expect(text).toContain("gh run rerun 123 --failed (cuando termine `check`)");
  });

  test("si solo falla `check`, lo nombra", () => {
    const text = describeRed([ci([job("e2e", "success"), job("check", "failure")])]);

    expect(text).toContain("check: falló");
  });

  test("una corrida que no llegó a tener jobs dice cómo terminó", () => {
    expect(describeRed([ci([], { conclusion: "startup_failure" })])).toContain("«startup_failure»");
  });
});

describe("cuando un push nuevo cancela la corrida", () => {
  const cancelled = ci([
    job("e2e", "cancelled", { annotations: [SUPERSEDED] }),
    job("check", "failure"),
  ]);

  test("se reconoce por la anotación", () => {
    expect(wasSuperseded([cancelled])).toBe(true);
    expect(wasSuperseded([ci([job("e2e", "cancelled")])])).toBe(false);
  });

  test("lo dice y manda a esperar la nueva, sin proponer repetir la vieja", () => {
    const text = describeRed([cancelled], { superseded: true, pr: 61 });

    expect(text).toContain("Cancelada");
    expect(text).toContain("no es una falla de pruebas");
    expect(text).toContain("pnpm ci:wait 61");
    expect(text).not.toContain("rerun");
    expect(text).not.toContain("Rojo");
  });

  test("si un job ya había fallado, sigue siendo rojo", () => {
    const run = ci([
      job("static", "failure"),
      job("e2e", "cancelled", { annotations: [SUPERSEDED] }),
    ]);

    const text = describeRed([run], { superseded: true, pr: 61 });

    expect(text).toMatch(/^Rojo/);
    expect(text).toContain("static: falló");
    expect(text).toContain("pnpm ci:wait 61");
    expect(text).not.toContain("no es una falla de pruebas");
  });
});

describe("al agotarse el tiempo", () => {
  test("dice qué sigue corriendo, qué está en cola y qué ya no pasó", () => {
    const text = describeTimeout(
      [active([job("static", "failure"), running("e2e"), running("test-web", "queued")])],
      30,
    );

    expect(text).toBe(
      "Se agotaron los 30 min. Falta: e2e (corriendo), test-web (en cola). Ya no pasó: static.",
    );
  });

  test("si solo falta `check`, lo nombra aunque todavía no exista", () => {
    expect(describeTimeout([active([job("e2e", "success")])], 30)).toContain("Falta: check");
  });
});

test.each([
  ["gh: Not Found (HTTP 404)", true],
  ["gh: Bad credentials (HTTP 401)", true],
  ["gh: Server Error (HTTP 502)", false],
  ["error connecting to api.github.com", false],
])("«%s» termina la espera sin reintentar: %s", (message, expected) => {
  expect(isPermanentError(message)).toBe(expected);
});
