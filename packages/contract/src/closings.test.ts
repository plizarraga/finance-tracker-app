import { expect, test } from "vite-plus/test";
import { isReconciled, lastFinishedMonth, monthToClose } from "./closings.ts";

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

test.each([
  ["el 1 de enero, diciembre del año anterior", "2027-01-01", "2026-12"],
  ["a mitad de mes, el mes anterior", "2027-03-15", "2027-02"],
  ["el último día del mes, todavía el anterior", "2027-01-31", "2026-12"],
])("el último mes terminado es, %s", (_title, today, expected) => {
  expect(lastFinishedMonth(today)).toBe(expected);
});

const account = (openingDate: string, archived = false) => ({ openingDate, archived });

test.each([
  ["nunca ha cerrado", [account("2026-12-31")], null, "2026-12"],
  ["el último cierre es de antes", [account("2026-01-01")], "2026-11", "2026-12"],
  ["ya lo cerró", [account("2026-01-01")], "2026-12", null],
  ["sus cuentas empezaron después", [account("2027-01-01")], null, null],
  ["la cuenta que había está archivada", [account("2026-01-01", true)], null, null],
])("qué mes falta cerrar si %s", (_title, accounts, lastClosed, expected) => {
  expect(monthToClose("2027-01-01", accounts, lastClosed)).toBe(expected);
});
