import { expect, test } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { testId } from "@/test/test-id";
import { closingInvite, isClosable, lastClosedMonth } from "./closing-month.ts";

const ACCOUNT = buildAccount({ id: testId(1), name: "Nómina" });
const closed = (month: string) => ({ month, closedAt: 1 });
const open = (month: string) => ({ month, closedAt: null });

test.each([
  ["el 1 de enero invita a cerrar diciembre del año anterior", "2027-01-01", "2026-12"],
  ["el último día del mes todavía invita a cerrar el anterior", "2026-12-31", "2026-11"],
  ["a mitad de mes sigue siendo el que ya terminó", "2027-03-15", "2027-02"],
])("%s", (_title, today, month) => {
  expect(closingInvite(today, [], [ACCOUNT])).toEqual({ month, isStarted: false });
});

test("si ya se cuadró algo invita a seguir", () => {
  expect(closingInvite("2027-01-02", [open("2026-12")], [ACCOUNT])).toEqual({
    month: "2026-12",
    isStarted: true,
  });
});

test("con el último mes cerrado no invita, aunque quede uno viejo a medias", () => {
  const closings = [closed("2026-12"), open("2026-10")];
  expect(closingInvite("2027-01-02", closings, [ACCOUNT])).toBeUndefined();
});

test("con un mes viejo cerrado invita al último que terminó", () => {
  expect(closingInvite("2027-02-01", [closed("2026-12")], [ACCOUNT])?.month).toBe("2027-01");
});

test.each([
  ["archivadas", { archived: true }],
  ["que empezaron después de ese mes", { openingDate: "2027-01-01" }],
])("sin cuentas, o con cuentas %s, no hay qué cerrar", (_title, change) => {
  const account = buildAccount({ id: testId(1), name: "Nómina", ...change });
  expect(closingInvite("2027-01-02", [], [account])).toBeUndefined();
});

test("el que se puede reabrir es el último cerrado", () => {
  expect(lastClosedMonth([open("2027-01"), closed("2026-12"), closed("2026-11")])).toBe("2026-12");
});

test.each([
  ["2026-12", true],
  ["2026-11", true],
  ["2027-01", false],
  ["2026-13", false],
  ["diciembre", false],
])("de la dirección, el mes %s se puede abrir: %s", (month, expected) => {
  expect(isClosable(month, "2027-01-01")).toBe(expected);
});
