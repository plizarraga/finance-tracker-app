import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi } from "../test/closing-api.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const ACCOUNTS = [makeAccount(testId(101), "Nómina")];

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T12:00:00") }));
afterEach(() => void vi.useRealTimers());

test("Cuentas invita a cerrar el mes que terminó", async () => {
  closingApi({ accounts: ACCOUNTS });
  openApp("/cuentas");
  await screen.findByText("Ya puedes cerrar diciembre");
  const link = screen.getByRole("link", { name: "Cuadrar cuentas" });
  expect(link.getAttribute("href")).toBe("/cuentas/cierre/2026-12");
});

test("un cierre empezado se ofrece seguir", async () => {
  closingApi({ accounts: ACCOUNTS, closings: [{ month: "2026-12", closedAt: null }] });
  openApp("/cuentas");
  expect(await screen.findByRole("link", { name: "Seguir cuadrando" })).toBeTruthy();
});

test("con el mes cerrado ya no invita y deja llegar a él", async () => {
  closingApi({ accounts: ACCOUNTS, closings: [{ month: "2026-12", closedAt: 1 }] });
  openApp("/cuentas");
  await screen.findByRole("link", { name: "Diciembre de 2026 está cerrado" });
  expect(screen.queryByText(/Ya puedes cerrar/)).toBeNull();
});

test("los saldos se ven aunque no se sepa del cierre", async () => {
  const api = closingApi({ accounts: ACCOUNTS });
  api.failNext("list", () => fail(400));
  openApp("/cuentas");
  await screen.findByText("Nómina");
  expect(screen.queryByRole("alert")).toBeNull();
});
