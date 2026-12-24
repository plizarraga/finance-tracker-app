import { expect, test } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { testId } from "@/test/test-id";
import {
  appearedHint,
  duplicateHint,
  inTransitHint,
  otherAccountHint,
  yieldHint,
} from "../test/closing.factory.ts";
import { hintQuestion, nextHint } from "./hint-question.ts";

const BANK = buildAccount({ id: testId(101), name: "Nómina" });
const CASH = buildAccount({ id: testId(102), name: "Efectivo", kind: "cash" });
const NAMES = new Map([
  [BANK.id, "Nómina"],
  [CASH.id, "Efectivo"],
]);
const TODAY = "2027-01-02";
const TAXI = buildMovement({ id: testId(1), name: "Taxi", cents: 18_000, date: "2026-12-12" });
const TAXI_AGAIN = { ...TAXI, id: testId(2), date: "2026-12-13" };
const TACOS = buildMovement({
  id: testId(3),
  name: "Tacos",
  cents: 15_000,
  date: "2026-12-21",
  accountId: CASH.id,
});
const TRANSFER = { ...TACOS, type: "transfer", name: "Retiro", toAccountId: testId(103) } as const;

const ask = (hint: Parameters<typeof hintQuestion>[0]) =>
  hintQuestion(hint, { account: BANK, names: NAMES, today: TODAY });

test("de un repetido dice los dos días y cuál se borraría", () => {
  expect(ask(duplicateHint(TAXI, TAXI_AGAIN))).toEqual({
    title: "¿Registraste dos veces «Taxi»?",
    detail: "Hay dos de $180.00: del 12 de diciembre de 2026 y del 13 de diciembre de 2026.",
    confirm: "Sí, borrar el del 13 dic",
  });
});

test("de un repetido el mismo día no hay que distinguir cuál se borra", () => {
  expect(ask(duplicateHint(TAXI, { ...TAXI_AGAIN, date: TAXI.date }))).toMatchObject({
    detail: "Hay dos de $180.00 del 12 de diciembre de 2026.",
    confirm: "Sí, borrar uno",
  });
});

test.each([
  ["un gasto", TACOS, "accountId", "¿Pagaste «Tacos» con «Nómina»?"],
  ["un ingreso", { ...TACOS, type: "income" }, "accountId", "¿«Tacos» entró a «Nómina»?"],
  ["el origen de una transferencia", TRANSFER, "accountId", "¿«Retiro» salió de «Nómina»?"],
  ["el destino de una transferencia", TRANSFER, "toAccountId", "¿«Retiro» llegó a «Nómina»?"],
] as const)("de %s en otra cuenta pregunta «%s»", (_what, movement, field, title) => {
  expect(ask(otherAccountHint(movement, BANK.id, field)).title).toBe(title);
});

test("de uno en otra cuenta dice dónde está y qué se cambia", () => {
  expect(ask(otherAccountHint(TACOS, BANK.id))).toMatchObject({
    detail: "Es de $150.00, del 21 de diciembre de 2026, y está en «Efectivo».",
    confirm: "Sí, cambiar a «Nómina»",
  });
});

test("de un pendiente pregunta si el banco ya lo muestra", () => {
  expect(ask(appearedHint(TAXI))).toEqual({
    title: "¿«Taxi» ya aparece en «Nómina»?",
    detail:
      "Es de $180.00, del 12 de diciembre de 2026. Lo apartaste porque el banco aún no lo mostraba.",
    confirm: "Sí, ya aparece",
  });
});

test("de uno en camino pregunta si el banco todavía no lo muestra", () => {
  expect(ask(inTransitHint(TAXI))).toEqual({
    title: "¿«Taxi» aún no aparece en «Nómina»?",
    detail: "Es de $180.00, del 12 de diciembre de 2026. Si es así, no hay nada que corregir.",
    confirm: "Aún no aparece",
  });
});

test.each([
  ["sin historial no dice cuánto suele dar", null, false, undefined],
  ["parecido a lo de siempre lo dice", 80_000, false, "Suele dar $800.00."],
  [
    "fuera de lo normal advierte",
    20_000,
    true,
    "Suele dar $200.00: revisa que no falte algo más antes de registrarlo.",
  ],
])("de un rendimiento %s", (_when, usualCents, unusual, detail) => {
  const hint = yieldHint({ cents: 85_000, accountId: BANK.id }, { usualCents, unusual });
  expect(ask(hint)).toEqual({
    title: "¿«Nómina» te dio un rendimiento?",
    detail,
    confirm: "Registrar rendimiento de $850.00",
  });
});

test("«No es ese» pasa a la siguiente pista y, después de la última, a ninguna", () => {
  const hints = [duplicateHint(TAXI, TAXI_AGAIN), inTransitHint(TAXI)];
  const first = nextHint(hints, [], BANK);
  const second = nextHint(hints, [first?.id ?? ""], BANK);
  expect(first?.hint).toBe(hints[0]);
  expect(second?.hint).toBe(hints[1]);
  expect(nextHint(hints, [first?.id ?? "", second?.id ?? ""], BANK)).toBeUndefined();
});

test("el efectivo no tiene nada en camino", () => {
  expect(nextHint([inTransitHint(TACOS)], [], CASH)).toBeUndefined();
});
