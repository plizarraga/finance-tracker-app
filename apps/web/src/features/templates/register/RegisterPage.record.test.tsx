import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, follow, link, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, offline } from "@/test/stub-api";
import {
  ARCHIVED_ACCOUNT,
  COFFEE,
  GROCERIES,
  NOON,
  PHONE,
  PHONE_DUE,
  TODAY,
} from "../test/december-templates.ts";
import { openRegister } from "../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Lo que el lector de pantalla anuncia sin mover el foco. */
const announced = () => screen.getAllByRole("status").map(({ textContent }) => textContent);

test("un toque registra con fecha de hoy la que tocaba", async () => {
  const { bodies } = openRegister();

  await tap(/^Celular/);

  expect(await screen.findByText("Celular, $300 guardado")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({
      type: "expense",
      name: "Celular",
      cents: 30_000,
      date: TODAY,
      templateId: PHONE_DUE.id,
      templateDueDate: TODAY,
    }),
  ]);
});

test("mientras la API no responde dice «Guardando…», no «guardado»", async () => {
  const { holdNextRecord } = openRegister();
  holdNextRecord();

  await tap(/^Celular/);

  expect(await screen.findByText("Guardando…")).toBeTruthy();
  expect(announced()).toContain("Guardando…");
  expect(screen.queryByText(/guardado/)).toBeNull();
});

test("cuando la API responde dice «guardado»", async () => {
  const { bodies, holdNextRecord } = openRegister();
  const release = holdNextRecord();
  await tap(/^Celular/);
  await waitFor(() => expect(bodies("record")).toHaveLength(1));

  release();

  expect(await screen.findByText("Celular, $300 guardado")).toBeTruthy();
  expect(announced()).toContain("Celular, $300 guardadoDeshacer");
});

test("dos toques seguidos registran uno, aunque la respuesta llegue entre los dos", async () => {
  const { bodies } = openRegister();
  await tap(/^Café/);
  await screen.findByText("Café, $57.50 guardado");

  await tap(/^Café/);

  expect(bodies("record")).toHaveLength(1);
});

test("tocar otra mientras una se guarda registra las dos", async () => {
  const { bodies, holdNextRecord } = openRegister();
  holdNextRecord();
  await tap(/^Celular/);

  await tap(/^Café/);

  expect(await screen.findByText("Café, $57.50 guardado")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({ name: "Celular" }),
    expect.objectContaining({ name: "Café" }),
  ]);
});

test.each([
  ["sin monto", GROCERIES, /^Despensa/],
  ["con una cuenta archivada", { ...PHONE, accountId: ARCHIVED_ACCOUNT }, /^Celular/],
])("%s abre el teclado en vez de registrar", async (_, template, name) => {
  const { router, bodies } = openRegister([template]);

  await tap(name);

  expect(await button("Volver")).toBeTruthy();
  expect(router.state.location.pathname).toBe(`/registrar/capturar/${template.id}`);
  expect(bodies("record")).toEqual([]);
});

test("«Deshacer» borra lo que se registró y quita el aviso", async () => {
  const { bodies } = openRegister();
  await tap(/^Café/);

  await tap("Deshacer");

  await waitFor(() => expect(screen.queryByText("Café, $57.50 guardado")).toBeNull());
  await waitFor(() => expect(screen.queryByText("Deshaciendo…")).toBeNull());
  expect(bodies("unrecord")).toEqual([{ id: bodies("record")[0]?.id }]);
});

test("al deshacer se vuelven a pedir las plantillas", async () => {
  const { requests } = openRegister();
  await tap(/^Café/);
  await button("Deshacer");
  requests.length = 0;

  await tap("Deshacer");

  await waitFor(() => expect(requests).toContain("/templates"));
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

test("si la API no deja deshacer, dice por qué", async () => {
  const { answerNext } = openRegister();
  answerNext("unrecord", () => fail(409, "La plantilla cambió mientras tanto."));
  await tap(/^Café/);

  await tap("Deshacer");

  expect(await screen.findByText("La plantilla cambió mientras tanto.")).toBeTruthy();
});

test("sin red dice que no se guardó", async () => {
  const { answerNext } = openRegister();
  answerNext("record", offline);

  await tap(/^Café/);

  expect(await screen.findByText(/^No se guardó Café\./)).toBeTruthy();
});

test("«Reintentar» manda exactamente lo mismo", async () => {
  const { bodies, answerNext } = openRegister();
  answerNext("record", offline);
  await tap(/^Café/);

  await tap("Reintentar");

  expect(await screen.findByText("Café, $57.50 guardado")).toBeTruthy();
  const [first] = bodies("record");
  expect(bodies("record")).toEqual([first, first]);
});

test("al salir de la pantalla el aviso se va", async () => {
  openRegister();
  await tap(/^Café/);
  await button("Deshacer");
  await follow("Movimientos");
  await title("Movimientos");

  await follow("Registrar");

  expect(await link("Ver todas")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

test("al volver a la pantalla las listas se piden otra vez", async () => {
  const { requests } = openRegister();
  await tap(/^Café/);
  await button("Deshacer");
  await follow("Movimientos");
  await title("Movimientos");

  await follow("Registrar");

  expect(await link("Ver todas")).toBeTruthy();
  expect(requests.filter((request) => request === "/accounts").length).toBeGreaterThan(1);
});

/** Celular llegó a la API y pasó a enero, pero el teléfono no recibió la respuesta y se cerró la app. */
async function reopenAfterLostAnswer() {
  const api = openRegister();
  api.answerNext("record", () => {
    api.changeTemplates([{ ...PHONE_DUE, nextDate: "2027-01-22" }, COFFEE]);
    return offline();
  });
  await tap(/^Celular/);
  await screen.findByText(/^No se guardó Celular\./);
  api.router.unmount();
  openApp("/registrar");
  return api;
}

test("sin respuesta, al abrir otra vez la app la plantilla ya pasó a la fecha que sigue", async () => {
  await reopenAfterLostAnswer();

  expect((await button(/^Celular/)).textContent).toContain("22 ene 2027");
  expect(screen.queryByRole("region", { name: "Te toca" })).toBeNull();
});

test("sin respuesta, volver a tocarla manda lo mismo aunque la fecha haya avanzado", async () => {
  const { bodies } = await reopenAfterLostAnswer();

  await tap(/^Celular/);

  expect(await screen.findByText("Celular, $300 guardado")).toBeTruthy();
  const [first] = bodies("record");
  expect(bodies("record")).toEqual([first, first]);
});
