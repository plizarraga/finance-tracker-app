import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, sheetButton, sheetOptions, tap, tapInSheet } from "@/test/actions";
import { fail } from "@/test/stub-api";
import { COFFEE, FOOD, NOON, PHONE_DUE, TODAY } from "../../test/december-templates.ts";
import { openRegister } from "../../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const LIST = "Por enviar";
const monthClosed = () => fail(409, "Diciembre ya está cerrado.", "month_closed");

/** El Celular de hoy y un Café, registrados sin red. */
async function keepTwo() {
  const api = openRegister();
  await button(/^Celular/);
  api.disconnect();
  await tap(/^Celular/);
  await tap(/^Café/);
  await screen.findByText("Sin conexión. 2 se van a enviar después.");
  return api;
}

/** Al volver la red el Celular, que va primero, no se acepta. */
async function rejectPhone(answer: () => Response) {
  const api = await keepTwo();
  api.answerNext("record", answer);
  api.reconnect();
  await button("1 no se pudo enviar.");
  return api;
}

/** Abre para corregir el Celular que no se aceptó. */
async function correctPhone() {
  await tap("1 no se pudo enviar.");
  await tapInSheet(LIST, /^Celular/);
  await tapInSheet("Celular", "Corregir");
}

const inSheet = async (name: string) => within(await screen.findByRole("dialog", { name }));

test("la línea abre lo que está por enviarse, en el orden en que se registró", async () => {
  await keepTwo();

  await tap("Sin conexión. 2 se van a enviar después.");

  expect(await sheetOptions(LIST)).toEqual([
    expect.stringMatching(/^Celular.*300/),
    expect.stringMatching(/^Café.*57\.50/),
  ]);
});

test("uno que no se acepta no detiene a los demás", async () => {
  const { stored } = await rejectPhone(monthClosed);

  await waitFor(() => expect(stored()).toHaveLength(1));

  expect(stored()).toEqual([expect.objectContaining({ name: "Café" })]);
});

test("se ve cuál no se aceptó y por qué", async () => {
  await rejectPhone(monthClosed);

  await tap("1 no se pudo enviar.");

  expect(await sheetOptions(LIST)).toEqual([
    expect.stringMatching(/^Celular.*Diciembre ya está cerrado\./),
  ]);
});

test("lo que no se aceptó no se manda otra vez solo", async () => {
  const { bodies, reconnect } = await rejectPhone(monthClosed);
  await waitFor(() => expect(bodies("record")).toHaveLength(2));

  reconnect();
  await button("1 no se pudo enviar.");

  expect(bodies("record")).toHaveLength(2);
});

test("corregirlo lo manda con el mismo id y conserva la fecha de la plantilla que cumple", async () => {
  const { bodies, stored } = await rejectPhone(() =>
    fail(422, "La categoría «Servicios» está archivada.", "category_archived"),
  );
  await correctPhone();
  await tap(/^Categoría/);
  await tap("Comida");

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(stored()).toContainEqual({ ...bodies("record")[0], categoryId: FOOD });
  expect(bodies("record").at(-1)).toMatchObject({ templateDueDate: TODAY });
});

test("si la corrección se deshace, lo que se guarde después es otro y conserva la fecha que cumple", async () => {
  const { bodies, stored } = await rejectPhone(monthClosed);
  await correctPhone();
  await tap("Guardar");
  await tap("Deshacer");

  await tap("Guardar");

  await button("Listo");
  const [rejected, saved] = [bodies("record")[0], bodies("record").at(-1)];
  expect(stored()).toContainEqual(expect.objectContaining({ templateDueDate: TODAY }));
  expect(saved?.id).not.toBe(rejected?.id);
});

test("al corregir se ve por qué no se aceptó", async () => {
  await rejectPhone(monthClosed);

  await correctPhone();

  expect(await screen.findByText("No se pudo enviar. Diciembre ya está cerrado.")).toBeTruthy();
});

test("si la corrección tampoco se acepta, sigue en la lista", async () => {
  const { answerNext, router } = await rejectPhone(monthClosed);
  await correctPhone();
  await button("Guardar");
  answerNext("record", monthClosed);
  await tap("Guardar");
  await waitFor(() => expect(alerts()).toContain("Diciembre ya está cerrado."));

  await router.navigate(-1);

  expect(await button("1 no se pudo enviar.")).toBeTruthy();
});

test("si la fecha de la plantilla ya estaba registrada, corregirlo lo guarda como uno más", async () => {
  const { bodies } = await rejectPhone(() =>
    fail(409, "Esa fecha de la plantilla ya está registrada.", "template_already_recorded"),
  );
  await correctPhone();

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record").at(-1)).toMatchObject({ templateId: PHONE_DUE.id });
  expect(bodies("record").at(-1)).not.toHaveProperty("templateDueDate");
});

test("quitar uno pregunta antes, y «Cancelar» lo deja", async () => {
  await keepTwo();
  await tap("Sin conexión. 2 se van a enviar después.");
  await tapInSheet(LIST, /^Café/);
  await tapInSheet("Café", "Quitar");

  await tapInSheet("¿Quitar «Café»?", "Cancelar");

  expect(await button("Sin conexión. 2 se van a enviar después.")).toBeTruthy();
});

test("lo que se quita ya no se manda", async () => {
  const { stored, reconnect } = await keepTwo();
  await tap("Sin conexión. 2 se van a enviar después.");
  await tapInSheet(LIST, /^Café/);
  await tapInSheet("Café", "Quitar");
  await tapInSheet("¿Quitar «Café»?", "Quitar gasto");
  await button("Sin conexión. 1 se va a enviar después.");

  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([expect.objectContaining({ name: "Celular" })]);
});

test("lo que espera no ofrece corregirlo: se quita y se registra otra vez", async () => {
  await keepTwo();
  await tap("Sin conexión. 2 se van a enviar después.");

  await tapInSheet(LIST, /^Café/);

  expect(await sheetOptions("Café")).toEqual(["Quitar"]);
});

test("si todo se envía con la lista abierta, lo dice", async () => {
  const { reconnect } = await keepTwo();
  await tap("Sin conexión. 2 se van a enviar después.");
  await sheetButton(LIST, /^Café/);

  reconnect();

  const sheet = await inSheet(LIST);
  expect(await sheet.findByText("Ya se envió todo.")).toBeTruthy();
});

test("lo que se deshizo y no se pudo borrar dice que sigue en Movimientos", async () => {
  const { loseNextAnswer, answerNext } = openRegister([COFFEE]);
  loseNextAnswer();
  await tap(/^Café/);
  await button("1 por enviar.");
  answerNext("unrecord", monthClosed);
  await tap("Deshacer");
  await tap("1 no se pudo borrar.");

  await tapInSheet(LIST, /^Café/);

  const sheet = await inSheet("Café");
  expect(sheet.getByText(/sigue en Movimientos/)).toBeTruthy();
});

test("corregir uno que ya no está por enviarse lo dice", async () => {
  const { router } = openRegister();
  await button(/^Celular/);

  await router.navigate("/registrar/otro", { state: { correct: PHONE_DUE.id } });

  expect(await screen.findByText("Este ya no está por enviarse")).toBeTruthy();
});
