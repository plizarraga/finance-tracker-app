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

const entry = () => screen.findByRole("link", { name: "Cerrar mes" });

test("Cuentas invita a cerrar el mes que terminó", async () => {
  closingApi({ accounts: ACCOUNTS });

  openApp("/cuentas");

  expect(await screen.findByText("Ya puedes cerrar diciembre")).toBeTruthy();
  expect((await entry()).getAttribute("href")).toBe("/cuentas/cierre/2026-12");
});

test("un cierre empezado dice que quedó a medias", async () => {
  closingApi({ accounts: ACCOUNTS, closings: [{ month: "2026-12", closedAt: null }] });

  openApp("/cuentas");

  expect(await screen.findByText("El cierre de diciembre está a medias")).toBeTruthy();
});

test("con el mes cerrado lo dice, y solo el círculo lleva a él", async () => {
  closingApi({ accounts: ACCOUNTS, closings: [{ month: "2026-12", closedAt: 1 }] });

  openApp("/cuentas");
  await screen.findByText("Diciembre de 2026 está cerrado");

  expect((await entry()).getAttribute("href")).toBe("/cuentas/cierre/2026-12");
  expect(screen.queryByRole("link", { name: /está cerrado/ })).toBeNull();
});

test("mientras falta cerrar el último mes, el cerrado de antes se puede abrir", async () => {
  closingApi({ accounts: ACCOUNTS, closings: [{ month: "2026-11", closedAt: 1 }] });

  openApp("/cuentas");
  const link = await screen.findByRole("link", { name: "Noviembre de 2026 está cerrado" });

  expect(link.getAttribute("href")).toBe("/cuentas/cierre/2026-11");
});

test("los saldos se ven aunque no se sepa del cierre", async () => {
  const api = closingApi({ accounts: ACCOUNTS });
  api.failNext("list", () => fail(400));

  openApp("/cuentas");
  await screen.findByText("Nómina");

  expect(screen.queryByRole("alert")).toBeNull();
});
