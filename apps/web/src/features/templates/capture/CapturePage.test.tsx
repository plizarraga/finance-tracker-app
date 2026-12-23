import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, sheetOptions, tap, typeAmount } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { openCapture } from "../test/capture-page.ts";
import {
  ARCHIVED_ACCOUNT,
  ARCHIVED_CATEGORY,
  CASH,
  CHECKING,
  FOOD,
  GROCERIES,
  NOON,
  PHONE,
  SERVICES,
  TODAY,
} from "../test/december-templates.ts";
import { templateApi } from "../test/template-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const ARCHIVED = { ...PHONE, accountId: ARCHIVED_ACCOUNT, categoryId: ARCHIVED_CATEGORY };

test("se confirma con su monto, su nombre y su cuenta", async () => {
  await openCapture(GROCERIES);
  await typeAmount("845.5");

  await tap("Guardar");

  expect(await screen.findByText("−$845.50")).toBeTruthy();
  expect(screen.getByText("Despensa, Nómina")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Guardar como plantilla" })).toBeNull();
});

test("se guarda con el monto tecleado, la fecha de hoy y lo de la plantilla", async () => {
  const { bodies } = await openCapture(GROCERIES);
  await typeAmount("845.5");

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({
      type: "expense",
      name: "Despensa",
      cents: 84_550,
      date: TODAY,
      accountId: CHECKING,
      categoryId: SERVICES,
      templateId: GROCERIES.id,
    }),
  ]);
});

test("el nombre se cambia tocando el título, solo en este movimiento", async () => {
  const { bodies } = await openCapture(PHONE);
  await tap(/^Celular/);
  await userEvent.type(await screen.findByRole("textbox", { name: "Nombre" }), ": recarga");
  await tap("Listo");
  await button(/^Celular: recarga/);

  await tap("Guardar");

  expect(await screen.findByText("Celular: recarga, Nómina")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ name: "Celular: recarga" })]);
  expect(bodies("update")).toEqual([]);
});

test("una atrasada se guarda con hoy y dice qué fecha cumple", async () => {
  const { bodies } = await openCapture({
    ...PHONE,
    repeatMonths: 1,
    nextDate: "2026-12-18",
    anchorDay: 18,
  });

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({ date: TODAY, templateDueDate: "2026-12-18" }),
  ]);
});

test("con la cuenta y la categoría archivadas dice cuáles son", async () => {
  await openCapture(ARCHIVED);

  expect(await screen.findByText("La cuenta «Vieja» está archivada. Elige otra.")).toBeTruthy();
  expect(screen.getByText("La categoría «Antigua» está archivada. Elige otra.")).toBeTruthy();
});

test("en lugar de lo archivado solo se ofrece lo activo", async () => {
  await openCapture(ARCHIVED);
  await tap("Elige la cuenta");

  const accounts = await sheetOptions("¿Con qué pagaste?");
  await tap("Efectivo");
  await tap("Elige la categoría");
  const categories = await sheetOptions("¿En qué fue?");

  expect(accounts).toEqual(["Nómina", "Efectivo"]);
  expect(categories).toEqual(["Comida", "Servicios"]);
});

test("se guarda con lo que se eligió en lugar de lo archivado", async () => {
  const { bodies } = await openCapture(ARCHIVED);
  await tap("Elige la cuenta");
  await tap("Efectivo");
  await tap("Elige la categoría");
  await tap("Comida");

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({ accountId: CASH, categoryId: FOOD }),
  ]);
});

test("si la API lo rechaza se ve su mensaje y se puede repetir", async () => {
  const { answerNext } = await openCapture(PHONE);
  answerNext("record", () =>
    fail(409, "Esa fecha ya está registrada.", "template_already_recorded"),
  );

  await tap("Guardar");

  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(alerts()).toEqual(["Esa fecha ya está registrada."]);
  expect(await button("Guardar")).toBeTruthy();
});

test("si su categoría se archivó mientras tanto, aparece con el error para cambiarla", async () => {
  const { answerNext } = await openCapture(PHONE);
  answerNext("record", () => fail(422, "Está archivada.", "category_archived"));

  await tap("Guardar");

  expect(
    await screen.findByRole("button", { name: /^Categoría/, description: "Está archivada." }),
  ).toBeTruthy();
});

test("una plantilla que ya no existe lo dice", async () => {
  templateApi({ templates: [PHONE] });
  openApp(`/registrar/capturar/${testId(999)}`);

  expect(await screen.findByText("Esta plantilla ya no existe")).toBeTruthy();
});
