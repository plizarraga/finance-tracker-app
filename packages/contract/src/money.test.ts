import { expect, test } from "vite-plus/test";
import { formatMoney } from "./money.ts";

test.each([
  [6479000, "$64,790.00"],
  [-843000, "−$8,430.00"],
  [0, "$0.00"],
  [-7, "−$0.07"],
])("%i centavos se escriben «%s»", (cents, text) => {
  expect(formatMoney(cents)).toBe(text);
});
