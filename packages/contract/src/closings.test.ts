import { expect, test } from "vite-plus/test";
import { isReconciled } from "./closings.ts";

const TODAY = "2027-01-02";
const YESTERDAY = "2027-01-01";

test.each([
  ["coincide hoy", 0, TODAY, true, true],
  ["coincide hoy tras corregir algo", 0, TODAY, false, true],
  ["coincide y ya había cuadrado otro día", 0, YESTERDAY, true, true],
  ["coincide, pero al responder otro día no cuadraba", 0, YESTERDAY, false, false],
  ["ya no coincide", 1, TODAY, true, false],
  ["sin respuesta", null, null, false, false],
])("si la cuenta %s", (_title, differenceCents, answeredDate, answerReconciled, expected) => {
  expect(isReconciled({ differenceCents, answeredDate, answerReconciled }, TODAY)).toBe(expected);
});
