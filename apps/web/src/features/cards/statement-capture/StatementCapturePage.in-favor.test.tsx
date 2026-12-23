import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, tap, typeAmount, typedAmount } from "@/test/actions";
import { openCapture, openCard } from "../test/card-page.ts";
import { buildCaptured, buildCard, buildStatement } from "../test/card.factory.ts";
import { NOON } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const IN_FAVOR = buildCard({
  currentStatement: buildStatement({ askedCents: -5_000, remainingCents: 0 }),
});

test("un corte a favor no se da por hecho", async () => {
  await openCapture({ card: IN_FAVOR });

  await typeAmount("50");

  expect(screen.getByRole("button", { name: "Es saldo a mi favor", pressed: false })).toBeTruthy();
  expect(await typedAmount()).toBe("$50");
});

test("al marcarlo a favor, el signo se ve junto al monto", async () => {
  await openCapture({ card: IN_FAVOR });
  await typeAmount("50");

  await tap("Es saldo a mi favor");

  expect(await typedAmount()).toBe("−$50");
});

test("un monto a favor se guarda negativo", async () => {
  const { bodies } = await openCapture({ card: IN_FAVOR });
  await typeAmount("50");
  await tap("Es saldo a mi favor");

  await tap("Guardar");

  await waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: -5_000 })]),
  );
});

test.each([
  ["a favor", -5_000, true, "−$50"],
  ["por pagar", 5_000, false, "$50"],
])("al corregir uno guardado %s abre como quedó", async (_, bankCents, pressed, amount) => {
  openCard({
    card: buildCard({
      currentStatement: buildStatement({
        askedCents: -5_000,
        captured: buildCaptured({ bankCents }),
      }),
    }),
  });

  await follow(/Lo que pide el banco/);

  expect(await screen.findByRole("button", { name: "Es saldo a mi favor", pressed })).toBeTruthy();
  expect(await typedAmount()).toBe(amount);
});
