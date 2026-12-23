import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { alerts, button, tap, tapTwice, title } from "@/test/actions";
import { choose, errorOf, field, fill, setDate, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, held, offline } from "@/test/stub-api";
import { NEW_ACCOUNT_PATH } from "../account-paths.ts";
import { accountApi, CARD } from "../test/account-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

afterEach(() => void vi.restoreAllMocks());

test("lo que se debía en una de crédito se escribe en positivo y se guarda negativo", async () => {
  const { created } = accountApi();
  const router = openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");
  await choose("Tipo", "Tarjeta de crédito");
  await fill("Lo que debías", "1,250.50");
  await setDate("En esta fecha", "2026-12-31");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(router.state.location.pathname).toBe(CATALOG_PATH);
  expect(created).toEqual([
    {
      id: expect.any(String),
      name: "Azul",
      kind: "credit",
      openingCents: -125050,
      openingDate: "2026-12-31",
      earnsYield: false,
      statementDay: null,
      sortOrder: 0,
    },
  ]);
});

test("el día de corte solo lo lleva una de crédito", async () => {
  accountApi();
  openApp(NEW_ACCOUNT_PATH);
  await field("Nombre");
  const before = screen.queryByLabelText("Día de corte");

  await choose("Tipo", "Tarjeta de crédito");

  expect(before).toBeNull();
  expect(await field("Día de corte")).toBeTruthy();
});

test("el día de corte se guarda como número", async () => {
  const { created } = accountApi();
  openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");
  await choose("Tipo", "Tarjeta de crédito");
  await choose("Día de corte", "12");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(created).toEqual([expect.objectContaining({ statementDay: 12 })]);
});

test("dos toques en Guardar cuentan como uno", async () => {
  const { answers, created } = accountApi();
  const answer = held({});
  answers.create = answer.respond;
  openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");

  await tapTwice("Guardar");
  await button("Guardando…");
  await answer.release();

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(created).toHaveLength(1);
});

test("sin conexión lo dice y conserva lo escrito", async () => {
  const { answers } = accountApi();
  answers.create = offline;
  openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");

  await tap("Guardar");

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
  expect(await valueOf("Nombre")).toBe("Azul");
});

test("reintentar tras perder la conexión manda lo mismo, con el mismo id", async () => {
  const { answers, created } = accountApi();
  answers.create = offline;
  openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");
  await tap("Guardar");
  await screen.findByRole("alert");
  answers.create = () => ({});

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(created).toEqual([created[0], created[0]]);
});

test("si la primera sí llegó y después se corrigió algo, corrige esa cuenta en vez de atorarse", async () => {
  vi.spyOn(crypto, "randomUUID").mockReturnValue(CARD.id as ReturnType<Crypto["randomUUID"]>);
  const { answers, edited } = accountApi();
  answers.create = () => fail(409, "Ese id ya se usó.", "id_already_used");
  openApp(NEW_ACCOUNT_PATH);
  await fill("Nombre", "Azul");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(edited).toEqual([expect.objectContaining({ name: "Azul", openingCents: 0 })]);
});

test("sin nombre o con un monto que no es cantidad lo dice junto a cada campo", async () => {
  accountApi();
  openApp(NEW_ACCOUNT_PATH);
  await fill("Saldo inicial", "mil");

  await tap("Guardar");

  await waitFor(() => expect(alerts()).toHaveLength(2));
  expect(await errorOf("Nombre")).toBe("Escribe un nombre.");
  expect(await errorOf("Saldo inicial")).toBe("Escribe una cantidad, como 1,250.50.");
});

test("con campos por corregir no se manda, y el foco va al primero", async () => {
  const { created } = accountApi();
  openApp(NEW_ACCOUNT_PATH);
  await fill("Saldo inicial", "mil");
  const name = await field("Nombre");

  await tap("Guardar");

  await waitFor(() => expect(document.activeElement).toBe(name));
  expect(created).toEqual([]);
});
