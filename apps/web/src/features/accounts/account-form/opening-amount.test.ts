import { expect, test } from "vite-plus/test";
import { openingCentsOf, openingText } from "./opening-amount.ts";

test.each([
  ["credit", "8,430.00", -843000],
  ["checking", "8430", 843000],
  ["checking", "-50", -5000],
  ["credit", "-50", 5000],
  ["credit", "0", 0],
  ["cash", "", 0],
  ["credit", " ", 0],
  ["cash", "$1,234.5", 123450],
  ["cash", "mil", null],
  ["cash", "1.234", null],
] as const)("%s: «%s» se guarda como %o", (kind, text, cents) => {
  expect(openingCentsOf(kind, text)).toBe(cents);
});

test.each([
  ["credit", -843000, "8,430.00"],
  ["credit", 5000, "-50.00"],
  ["credit", 0, "0.00"],
  ["checking", 843000, "8,430.00"],
  ["checking", -5000, "-50.00"],
] as const)("%s con %i centavos se edita como «%s»", (kind, cents, text) => {
  expect(openingText(kind, cents)).toBe(text);
});
