import { screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { tap, title } from "@/test/actions";
import { choose, errorOf, field, fill, setDate, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { accountPath } from "../account-paths.ts";
import { accountApi, EDIT_CARD } from "../test/account-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

test("abre con lo guardado: la deuda, en positivo", async () => {
  accountApi();

  openApp(EDIT_CARD);

  expect([
    await valueOf("Nombre"),
    await valueOf("Lo que debías"),
    await valueOf("En esta fecha"),
  ]).toEqual(["Tarjeta", "8,430.00", "2026-01-01"]);
});

test("a una de crédito no le pregunta si da rendimientos", async () => {
  accountApi();

  openApp(EDIT_CARD);

  expect(await field("Nombre")).toBeTruthy();
  expect(screen.queryByLabelText("Da rendimientos")).toBeNull();
});

test("una que ya tiene día de corte abre con él", async () => {
  accountApi({ statementDay: 12 });

  openApp(EDIT_CARD);

  expect(await valueOf("Día de corte")).toBe("12");
});

test("el día de corte se le puede quitar", async () => {
  const { edited } = accountApi({ statementDay: 12 });
  openApp(EDIT_CARD);
  await choose("Día de corte", "Sin capturar");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(edited).toEqual([expect.objectContaining({ statementDay: null })]);
});

test("si deja de ser de crédito no se manda el día de corte", async () => {
  const { edited } = accountApi({ statementDay: 12 });
  openApp(EDIT_CARD);
  await choose("Tipo", "Efectivo");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(edited).toEqual([expect.not.objectContaining({ statementDay: 12 })]);
});

test.each([
  ["account_name_taken", 409, "Nombre"],
  ["opening_date_has_movements", 422, "En esta fecha"],
  ["month_closed", 422, "En esta fecha"],
])("el error %s sale junto a su campo y no borra lo escrito", async (code, status, label) => {
  const { answers } = accountApi();
  answers.edit = () => fail(status, "Explica qué pasó.", code);
  openApp(EDIT_CARD);
  await fill("Nombre", "Repetida");

  await tap("Guardar");

  await waitFor(async () => expect(await errorOf(label)).toBe("Explica qué pasó."));
  expect(await valueOf("Nombre")).toBe("Repetida");
});

test.each([
  ["account_name_taken", "Nombre", "Otra"],
  ["opening_date_has_movements", "En esta fecha", "2026-02-01"],
  ["month_closed", "En esta fecha", "2026-02-01"],
])("el error %s se quita al corregir su campo", async (code, label, value) => {
  const { answers } = accountApi();
  answers.edit = () => fail(422, "Explica qué pasó.", code);
  openApp(EDIT_CARD);
  await tap("Guardar");
  await screen.findByRole("alert");

  await setDate(label, value);

  await waitFor(async () => expect(await errorOf(label)).toBeUndefined());
});

test("al guardar se piden otra vez las cuentas", async () => {
  const { requests } = accountApi();
  openApp(EDIT_CARD);
  await field("Nombre");
  const before = requests.length;

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(requests.slice(before)).toContainEqual(expect.stringMatching(/^\/accounts\?/));
});

test("al guardar, los movimientos que ya se habían visto se piden otra vez", async () => {
  const { requests } = accountApi();
  const router = openApp("/movimientos");
  await screen.findByText("Aún no hay movimientos");
  await router.navigate(EDIT_CARD);
  await field("Nombre");
  const before = requests.length;

  await tap("Guardar");
  await title("Cuentas y categorías");
  await router.navigate("/movimientos");

  await waitFor(() =>
    expect(requests.slice(before)).toContainEqual(expect.stringMatching(/^\/movements/)),
  );
});

test("una dirección de una cuenta que no existe lo dice", async () => {
  accountApi();

  openApp(accountPath(testId(9)));

  expect(await screen.findByText("Esta cuenta no existe")).toBeTruthy();
});
