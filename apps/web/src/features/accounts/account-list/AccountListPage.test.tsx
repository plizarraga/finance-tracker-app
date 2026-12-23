import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

let accounts: () => unknown;

beforeEach(() => {
  accounts = () => ({
    accounts: [
      makeAccount("1", "Tarjeta", { kind: "credit", balanceCents: -843000 }),
      makeAccount("2", "Nómina", { balanceCents: 1000000 }),
      makeAccount("3", "Cerrada", { archived: true }),
    ],
  });
  stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => accounts(),
  });
});

test("muestra el total y una fila por cuenta, con la de crédito al final", async () => {
  openApp("/cuentas");
  await screen.findByText("Lo que tienes, ya sin lo que debes");
  expect(screen.getByText("$1,570.00")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    "Nómina$10,000.00",
    "Tarjeta−$8,430.00",
  ]);
});

test("si falla, lo dice y al reintentar aparece", async () => {
  const working = accounts;
  accounts = () => fail();
  openApp("/cuentas");
  await screen.findByRole("alert");
  accounts = working;
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Nómina");
});

test("sin cuentas lo dice", async () => {
  accounts = () => ({ accounts: [] });
  openApp("/cuentas");
  await screen.findByText("Aún no hay cuentas");
});
