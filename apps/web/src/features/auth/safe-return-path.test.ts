import { expect, test } from "vite-plus/test";
import { safeReturnPath } from "./safe-return-path.ts";

test.each([
  ["/cuentas", "/cuentas"],
  ["/movimientos?mes=2027-01", "/movimientos?mes=2027-01"],
  [null, "/registrar"],
  ["", "/registrar"],
  ["https://ajeno.example/x", "/registrar"],
  ["//ajeno.example/x", "/registrar"],
  ["/\\ajeno.example", "/registrar"],
  ["javascript:alert(1)", "/registrar"],
  ["/login", "/registrar"],
])("%s lleva a %s", (next, expected) => {
  expect(safeReturnPath(next)).toBe(expected);
});
