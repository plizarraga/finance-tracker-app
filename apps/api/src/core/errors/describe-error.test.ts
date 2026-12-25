import { DrizzleQueryError } from "drizzle-orm";
import { expect, test } from "vite-plus/test";
import { describeError } from "./describe-error.ts";

const CAUSE = new Error("D1_ERROR: no such table: session");
const queryError = () =>
  new DrizzleQueryError("select * from session where token = ?", ["token-inventado"], CAUSE);
const FAILED = {
  name: "Error",
  message: "Failed query",
  cause: { name: "Error", message: "D1_ERROR: no such table: session" },
};

test("de una consulta que falló dice la causa, sin sus parámetros", () => {
  expect(describeError(queryError())).toEqual(FAILED);
});

test("también si viene dentro de otro error, aunque repita su mensaje", () => {
  const { message } = queryError();

  const described = describeError(new Error(`No se guardó: ${message}`, { cause: queryError() }));

  expect(described).toEqual({
    name: "Error",
    message: "No se guardó: Failed query",
    cause: FAILED,
  });
});

test("de otro error dice su nombre y su mensaje", () => {
  expect(describeError(new TypeError("Falló."))).toEqual({ name: "TypeError", message: "Falló." });
});
