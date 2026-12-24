import { expect, test } from "vite-plus/test";
import { differenceText, missingMovement } from "./difference.ts";

const BANK = { id: "banco", kind: "checking" } as const;
const CARD = { id: "tarjeta", kind: "credit" } as const;

test.each([
  {
    when: "el banco tiene menos",
    account: BANK,
    cents: -12_050,
    title: "Faltan $120.50 por registrar",
    detail: "Falta un gasto, o hay un ingreso de más.",
  },
  {
    when: "el banco tiene más",
    account: BANK,
    cents: 12_050,
    title: "Hay $120.50 más de lo registrado",
    detail: "Falta un ingreso, o hay un gasto de más.",
  },
  {
    when: "queda menos crédito disponible",
    account: CARD,
    cents: -12_050,
    title: "Faltan $120.50 por registrar",
    detail: "Falta una compra, o hay un pago de más.",
  },
  {
    when: "queda más crédito disponible",
    account: CARD,
    cents: 12_050,
    title: "Hay $120.50 más de lo registrado",
    detail: "Falta un pago o una devolución, o hay una compra de más.",
  },
])("si $when dice «$title» y qué puede ser", ({ account, cents, title, detail }) => {
  expect(differenceText(account.kind, cents)).toEqual({ title, detail });
});

test.each([
  ["en el banco hay menos", "un gasto", BANK, -500, { type: "expense", accountId: "banco" }],
  ["en el banco hay más", "un ingreso", BANK, 500, { type: "income", accountId: "banco" }],
  [
    "en la tarjeta se debe más",
    "una compra",
    CARD,
    -500,
    { type: "expense", accountId: "tarjeta" },
  ],
  [
    "en la tarjeta se debe menos",
    "un pago a ella",
    CARD,
    500,
    { type: "transfer", accountId: "", toAccountId: "tarjeta" },
  ],
] as const)("si %s, «Registrar el que falta» abre %s", (_when, _what, account, cents, expected) => {
  expect(missingMovement(account, cents)).toEqual({ ...expected, cents: 500 });
});
