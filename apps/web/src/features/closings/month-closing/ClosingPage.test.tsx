import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi } from "../test/closing-api.ts";
import {
  answer,
  answered,
  CASH,
  endClosingDay,
  NOMINA,
  onPhone,
  PAGE,
  pageOf,
  reconciled,
  startClosingDay,
  tap,
  TAXI,
  TODAY,
} from "../test/closing-page.ts";
import { duplicateHint } from "../test/closing.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const closedDecember = { month: "2026-12", closedAt: 1 };

/** Abre el mes desde Cuentas, cuando la lista de cierres ya llegó. */
async function openAfterClosingsArrived(shownInAccounts: string) {
  const router = openApp("/cuentas");
  await screen.findByText(shownInAccounts);
  await act(() => router.navigate(PAGE));
}

test("abre en la primera cuenta que falta y pone el foco en su monto", async () => {
  closingApi({ accounts: [NOMINA, CASH], answers: { [NOMINA.id]: reconciled(1_000_000) } });

  openApp(PAGE);

  const field = await screen.findByRole("textbox", { name: "¿Cuánto efectivo tienes hoy?" });
  expect(document.activeElement).toBe(field);
});

test("cuadrar una cuenta lleva a la siguiente y, con todas, se cierra el mes", async () => {
  const api = closingApi({ accounts: [NOMINA, CASH] });
  openApp(PAGE);

  await answer("¿Cuánto hay hoy en «Nómina»?", "10,000");
  await tap("Seguir con «Efectivo»");
  await answer("¿Cuánto efectivo tienes hoy?", "500");
  await tap("Cerrar diciembre");

  expect(await screen.findByRole("heading", { name: "Diciembre quedó cerrado" })).toBeTruthy();
  expect(screen.getByText("Tus 2 cuentas cuadran con el banco y el efectivo.")).toBeTruthy();
  expect(api.bodies("close")).toEqual([{ today: TODAY }]);
});

test("una que coincide con una respuesta de otro día que no cuadró cuenta como faltante", async () => {
  const wasOff = answered(1_000_000, "2026-12-31");
  closingApi({
    accounts: [NOMINA, CASH],
    answers: { [NOMINA.id]: wasOff, [CASH.id]: reconciled(50_000) },
  });

  openApp(pageOf(CASH.id));

  expect(await button("Seguir con «Nómina»")).toBeTruthy();
  expect(await button("1 de 2 cuentas cuadran")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Nómina, cuadra" })).toBeNull();
});

test("en el teléfono las cuentas se eligen en una hoja", async () => {
  onPhone();
  closingApi({ accounts: [NOMINA, CASH] });
  openApp(PAGE);
  await tap("0 de 2 cuentas cuadran");
  const sheet = await screen.findByRole("dialog", { name: "Cuentas" });

  await userEvent.click(within(sheet).getByRole("button", { name: "Efectivo" }));

  expect(await screen.findByRole("heading", { name: "¿Cuánto efectivo tienes hoy?" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("lo que cuadra por una corrección queda registrado, y se guarda una sola vez", async () => {
  const twin = { ...TAXI, id: testId(3) };
  const api = closingApi({
    accounts: [NOMINA],
    movements: [TAXI, twin],
    hints: { [NOMINA.id]: [duplicateHint(TAXI, twin)] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en «Nómina»?", "9820");

  await tap("Sí, borrar uno");
  await tap("Borrar gasto");
  await tap("Cerrar diciembre");
  await screen.findByRole("heading", { name: "Diciembre quedó cerrado" });

  const same = { accountId: NOMINA.id, answeredCents: 982_000, pendingIds: [] };
  expect(api.bodies("check")).toEqual([same, same]);
});

test("si al cerrar una cuenta ya no cuadra, lo dice", async () => {
  const api = closingApi({ accounts: [NOMINA], answers: { [NOMINA.id]: reconciled(1_000_000) } });
  api.failNext("close", () => fail(409, "Falta cuadrar Nómina.", "accounts_not_reconciled"));
  openApp(PAGE);

  await tap("Cerrar diciembre");

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("Falta cuadrar Nómina.");
});

test("si el cierre no llega se puede reintentar", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  api.failNext("month", () => fail(400));
  openApp(PAGE);

  await tap("Reintentar");

  expect(await screen.findByRole("textbox", { name: "¿Cuánto hay hoy en «Nómina»?" })).toBeTruthy();
});

test("una cuenta archivada a la mitad ya no se pregunta", async () => {
  closingApi({ accounts: [NOMINA, { ...CASH, archived: true }] });

  openApp(pageOf(CASH.id));

  const heading = { name: "Esta cuenta ya no entra en el cierre" };
  expect(await screen.findByRole("heading", heading)).toBeTruthy();
  expect(await button("Seguir con «Nómina»")).toBeTruthy();
});

test("el último mes cerrado se reabre después de confirmar", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: reconciled(1_000_000) },
    closings: [closedDecember],
  });
  openApp(PAGE);
  await tap("Reabrir diciembre");
  const sheet = await screen.findByRole("dialog", { name: "¿Reabrir diciembre?" });
  const sentBefore = api.bodies("reopen");

  await userEvent.click(within(sheet).getByRole("button", { name: "Reabrir diciembre" }));

  expect(await button("Cerrar diciembre")).toBeTruthy();
  expect(sentBefore).toEqual([]);
});

test("si no se sabe si se puede reabrir, lo dice, y al reintentar el foco no salta al título", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: reconciled(1_000_000) },
    closings: [closedDecember],
  });
  api.failNext("list", () => fail());
  openApp(PAGE);
  await screen.findByText("No se pudo saber si se puede reabrir.");
  const focusedAtFirst = document.activeElement;

  await tap("Reintentar");
  await button("Reabrir diciembre");

  const title = screen.getByRole("heading", { name: "Diciembre quedó cerrado" });
  expect(focusedAtFirst).toBe(title);
  expect(document.activeElement).not.toBe(title);
});

test("un mes cerrado que no es el último no ofrece reabrirse", async () => {
  vi.setSystemTime(new Date("2027-02-01T12:00:00"));
  closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: reconciled(1_000_000) },
    closings: [{ month: "2027-01", closedAt: 2 }, closedDecember],
  });

  await openAfterClosingsArrived("Enero de 2027 está cerrado");
  await button("Listo");

  expect(screen.queryByRole("button", { name: "Reabrir diciembre" })).toBeNull();
});

test("un mes que no ha terminado regresa a Cuentas", async () => {
  closingApi({ accounts: [NOMINA] });

  const router = openApp("/cuentas/cierre/2027-01");

  await waitFor(() => expect(router.state.location.pathname).toBe("/cuentas"));
  expect(await screen.findByRole("heading", { level: 1, name: "Cuentas" })).toBeTruthy();
});
