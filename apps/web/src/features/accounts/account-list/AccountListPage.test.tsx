import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Account, CardOverview } from "contract";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, link, resumeAt, sheetButton, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildAccount } from "../test/account.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const OVERVIEW: CardOverview = {
  limitCents: 2_000_000,
  statement: { remainingCents: 451_900, dueDate: "2026-12-31" },
  nextStatementDate: "2027-01-12",
};
const CARD = buildAccount({
  id: "1",
  name: "Tarjeta",
  kind: "credit",
  balanceCents: -843_000,
  card: OVERVIEW,
});
const PAYROLL = buildAccount({ id: testId(102), name: "Nómina", balanceCents: 1_000_000 });
const CLOSED = buildAccount({ id: "3", name: "Cerrada", archived: true });
const ARCHIVE = `POST /accounts/${PAYROLL.id}/archive`;
const RESTORE = `POST /accounts/${PAYROLL.id}/restore`;

/** Abre Cuentas con esas cuentas. */
function openAccounts(accounts: () => Account[] | Response = () => [CARD, PAYROLL, CLOSED]) {
  const requests = stubApi({
    ...signedInApi({ accounts }),
    [ARCHIVE]: () => ({}),
    [RESTORE]: () => ({}),
    "/templates": () => ({ templates: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/movements/totals": () => ({ totals: [] }),
  });
  return { requests, router: openApp("/cuentas") };
}

const rowsIn = (section: HTMLElement) =>
  within(section)
    .getAllByRole("listitem")
    .map((row) => row.textContent);

test("muestra el total y una fila por cuenta, primero las tarjetas de crédito", async () => {
  openAccounts();

  expect(await screen.findByText("$1,570.00")).toBeTruthy();
  expect(screen.getAllByRole("region").map((section) => rowsIn(section))).toEqual([
    ["TarjetaFaltan 9 días · 31 dic $4,519.00 Por pagar Debes $8,430.00 Disponible $11,570.00"],
    ["NóminaCuenta de banco $10,000.00"],
  ]);
});

test("la tarjeta lleva a su pantalla", async () => {
  openAccounts();

  const card = await link(/Tarjeta/);

  expect(card.getAttribute("href")).toBe("/cuentas/tarjetas/1");
});
const paid = { remainingCents: 0, dueDate: "2026-12-31" };
const due = (dueDate: string) => ({ remainingCents: 451_900, dueDate });

test.each<[string, Partial<Account>, Partial<CardOverview>, string]>([
  [
    "pagada, dice cuándo es el siguiente corte",
    {},
    { statement: paid },
    "Siguiente corte: 12 ene $0.00 Por pagar Debes $8,430.00 Disponible $11,570.00",
  ],
  [
    "el último día",
    {},
    { statement: due("2026-12-22") },
    "Último día · 22 dic $4,519.00 Por pagar Debes $8,430.00 Disponible $11,570.00",
  ],
  [
    "vencida",
    {},
    { statement: due("2026-12-19") },
    "Pasaron 3 días · 19 dic $4,519.00 Por pagar Debes $8,430.00 Disponible $11,570.00",
  ],
  [
    "sin límite, no dice lo disponible",
    {},
    { limitCents: null },
    "Faltan 9 días · 31 dic $4,519.00 Por pagar Debes $8,430.00",
  ],
  [
    "antes del primer corte, lo principal es lo que se debe",
    {},
    { statement: null },
    "Siguiente corte: 12 ene $8,430.00 Debes Disponible $11,570.00",
  ],
  [
    "sin día de corte ni límite, solo lo que se debe",
    {},
    { statement: null, limitCents: null, nextStatementDate: null },
    "Tarjeta de crédito $8,430.00 Debes",
  ],
  [
    "con saldo a favor",
    { balanceCents: 20_000 },
    { statement: paid },
    "Siguiente corte: 12 ene $0.00 Por pagar A tu favor $200.00 Disponible $20,200.00",
  ],
  [
    "con saldo a favor y sin corte",
    { balanceCents: 20_000 },
    { statement: null, nextStatementDate: null },
    "Tarjeta de crédito $200.00 A tu favor Disponible $20,200.00",
  ],
  [
    "pasada del límite",
    { balanceCents: -2_050_000 },
    {},
    "Faltan 9 días · 31 dic $4,519.00 Por pagar Debes $20,500.00 Disponible −$500.00",
  ],
])("una tarjeta %s", async (_, account, card, text) => {
  openAccounts(() => [{ ...CARD, ...account, card: { ...OVERVIEW, ...card } }]);

  const row = await link(/^Tarjeta/);

  expect(row.textContent).toBe(`Tarjeta${text}`);
});

test("pide las cuentas una vez, con el día de hoy, y otra al cambiar el día", async () => {
  const { requests } = openAccounts();
  await link(/^Tarjeta/);
  const lists = () => requests.filter((one) => one.startsWith("/accounts"));
  expect(lists()).toEqual(["/accounts?today=2026-12-22"]);

  resumeAt(new Date("2026-12-23T08:00:00"));

  await waitFor(() =>
    expect(lists()).toEqual(["/accounts?today=2026-12-22", "/accounts?today=2026-12-23"]),
  );
});

test("si la respuesta de antes de medianoche llega después, las pide otra vez", async () => {
  vi.setSystemTime(new Date("2026-12-22T23:59:59"));
  let answer = () => {};
  const midnight = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const requests = stubApi({
    ...signedInApi(),
    "/accounts": async () => {
      await midnight;
      return { accounts: [CARD] };
    },
    "/templates": () => ({ templates: [] }),
  });
  openApp("/cuentas");
  const lists = () => requests.filter((one) => one.startsWith("/accounts"));
  await waitFor(() => expect(lists()).toEqual(["/accounts?today=2026-12-22"]));

  vi.setSystemTime(new Date("2026-12-23T00:00:01"));
  answer();

  await waitFor(() =>
    expect(lists()).toEqual(["/accounts?today=2026-12-22", "/accounts?today=2026-12-23"]),
  );
});

test("las demás abren una hoja que dice de qué tipo son y su saldo", async () => {
  openAccounts();

  await tap(/Nómina/);

  expect(
    await screen.findByRole("dialog", {
      name: "Nómina",
      description: "Cuenta de banco · $10,000.00",
    }),
  ).toBeTruthy();
});

test.each([
  ["Ver movimientos", "Movimientos"],
  ["Editar cuenta", "Nómina"],
])("en la hoja, «%s» lleva a «%s»", async (action, destination) => {
  openAccounts();
  await tap(/Nómina/);

  await tap(action);

  expect(await title(destination)).toBeTruthy();
});

test.each([
  ["Ver movimientos", "Movimientos"],
  ["Editar cuenta", "Nómina"],
])("volver de «%s» regresa a Cuentas, sin la hoja que lo abrió", async (action, destination) => {
  const { router } = openAccounts();
  await tap(/Nómina/);
  await tap(action);
  await title(destination);

  await act(() => router.navigate(-1));

  expect(await title("Cuentas")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(router.state.location.pathname).toBe("/cuentas");
});

test("«Ver movimientos» busca los de esa cuenta", async () => {
  const { router } = openAccounts();
  await tap(/Nómina/);

  await tap("Ver movimientos");

  expect(router.state.location).toMatchObject({
    pathname: "/movimientos/buscar",
    search: `?cuenta=${PAYROLL.id}`,
  });
});

test("desde su hoja se archiva al confirmar, una sola vez aunque se toque dos veces", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);

  await userEvent.dblClick(await sheetButton("¿Archivar «Nómina»?", "Archivar cuenta"));

  expect(await screen.findByText("Se archivó «Nómina»")).toBeTruthy();
  expect(requests.filter((one) => one === ARCHIVE)).toHaveLength(1);
});

test("«Deshacer» restaura la que se archivó", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);
  await userEvent.click(await sheetButton("¿Archivar «Nómina»?", "Archivar cuenta"));

  await tap("Deshacer");

  await waitFor(() => expect(requests).toContain(RESTORE));
});

test("«Cancelar» no la archiva y regresa a Cuentas", async () => {
  const { requests } = openAccounts();
  await tap(/Nómina/);
  await tap(/^Archivar cuenta/);

  await tap("Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await title("Cuentas")).toBeTruthy();
  expect(requests).not.toContain(ARCHIVE);
});

test("una ya archivada que conserva saldo no se ofrece archivar", async () => {
  openAccounts(() => [{ ...PAYROLL, balanceCents: 500, archived: true }]);

  await tap(/Nómina/);

  expect(await button("Editar cuenta")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Archivar/ })).toBeNull();
});

test.each([
  ["Transferir", "Transferencia"],
  ["Nueva cuenta", "Nueva cuenta"],
])("«%s» abre «%s»", async (action, destination) => {
  openAccounts();

  await follow(action);

  expect(await title(destination)).toBeTruthy();
});

test("si falla, lo dice", async () => {
  openAccounts(() => fail());

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No se pudo.")]));
});

test("al reintentar con éxito aparecen las cuentas", async () => {
  let accounts: () => Account[] | Response = () => fail();
  openAccounts(() => accounts());
  await screen.findByRole("alert");
  accounts = () => [PAYROLL];

  await tap("Reintentar");

  expect(await button(/Nómina/)).toBeTruthy();
});

test("sin cuentas lo dice", async () => {
  openAccounts(() => []);

  expect(await screen.findByText("Aún no hay cuentas")).toBeTruthy();
});
