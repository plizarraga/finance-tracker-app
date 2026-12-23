import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, tap, typeAmount, typedAmount } from "@/test/actions";
import { openCapture } from "../test/capture-page.ts";
import { GROCERIES, NOON, PHONE } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("con monto lo trae puesto", async () => {
  await openCapture(PHONE);

  expect(await typedAmount()).toBe("$300");
});

test.each([
  ["el primer número lo reemplaza", "4.5", "$4.5"],
  ["borrar lo corrige", "{Backspace}5", "$305"],
])("si ya trae monto, %s", async (_, keys, amount) => {
  await openCapture(PHONE);

  await userEvent.keyboard(keys);

  expect(await typedAmount()).toBe(amount);
});

test("Enter guarda el monto corregido", async () => {
  const { bodies } = await openCapture(PHONE);

  await userEvent.keyboard("{Backspace}5{Enter}");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ cents: 30_500 })]);
});

test("con el teclado de la app se lee a medio teclear, con su punto", async () => {
  await openCapture(GROCERIES);

  await typeAmount("845.5");

  expect(await typedAmount()).toBe("$845.5");
});

test("en el teclado físico la coma de los miles se ignora", async () => {
  await openCapture(GROCERIES);

  await userEvent.keyboard("1,234.5");

  expect(await typedAmount()).toBe("$1,234.5");
});

test("en cero no guarda", async () => {
  const { bodies } = await openCapture(GROCERIES);

  await tap("Guardar");

  expect((await button("Guardar")).getAttribute("aria-disabled")).toBe("true");
  expect(bodies("record")).toEqual([]);
});
