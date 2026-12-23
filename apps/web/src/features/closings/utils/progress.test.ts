import { expect, test } from "vite-plus/test";
import { closedSummary, mustAnswer, nextToReconcile } from "./progress.ts";

const TODAY = "2027-01-02";
const YESTERDAY = "2027-01-01";

/** Cuentas respondidas hoy; `null`, sin respuesta. */
const rows = (...differences: (number | null)[]) =>
  differences.map((differenceCents, i) => ({
    accountId: `cuenta ${i}`,
    differenceCents,
    answeredDate: differenceCents === null ? null : TODAY,
    answerReconciled: differenceCents === 0,
  }));

test.each([
  ["sigue con la próxima que falta", rows(0, 0, null, 5), "cuenta 0", "cuenta 2"],
  ["después de la última vuelve a la primera que falta", rows(null, 0, 0), "cuenta 2", "cuenta 0"],
  ["una que dejó de cuadrar cuenta como faltante", rows(-1, 0), "cuenta 1", "cuenta 0"],
  ["sin estar en ninguna empieza por la primera que falta", rows(0, null), undefined, "cuenta 1"],
  ["no propone la misma en la que se está", rows(null, 0), "cuenta 0", undefined],
  ["si todas cuadran no hay siguiente", rows(0, 0), "cuenta 0", undefined],
])("%s", (_title, accounts, current, expected) => {
  expect(nextToReconcile(accounts, TODAY, current)?.accountId).toBe(expected);
});

test("sin respuesta hay que preguntar cuánto hay hoy", () => {
  const unanswered = {
    answeredCents: null,
    answeredDate: null,
    differenceCents: null,
    answerReconciled: false,
  };

  expect(mustAnswer(unanswered, TODAY)).toBe(true);
});

test.each([
  ["hoy no cuadró", 5, TODAY, false, false],
  ["hoy cuadró", 0, TODAY, true, false],
  ["hoy se corrigió hasta cuadrar", 0, TODAY, false, false],
  ["hoy cuadraba y algo cambió", 5, TODAY, true, true],
  ["otro día cuadró y sigue igual", 0, YESTERDAY, true, false],
  ["otro día cuadraba y algo cambió", 5, YESTERDAY, true, true],
  ["otro día no cuadró", 5, YESTERDAY, false, true],
  ["otro día no cuadró, aunque ahora coincida", 0, YESTERDAY, false, true],
])(
  "hay que preguntar cuánto hay hoy: %s",
  (_title, differenceCents, answeredDate, answerReconciled, expected) => {
    const row = { answeredCents: 100, answeredDate, differenceCents, answerReconciled };

    expect(mustAnswer(row, TODAY)).toBe(expected);
  },
);

test.each([
  [["checking", "cash", "credit"], "Tus 3 cuentas cuadran con el banco y el efectivo."],
  [["checking", "investment"], "Tus 2 cuentas cuadran con el banco."],
  [["checking"], "Tu cuenta cuadra con el banco."],
  [["cash"], "Tu cuenta cuadra con el efectivo."],
] as const)("al cerrar con %j dice «%s»", (kinds, expected) => {
  expect(closedSummary([...kinds])).toBe(expected);
});
