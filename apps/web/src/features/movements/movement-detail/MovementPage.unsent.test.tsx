import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { NOON } from "@/features/templates/test/december-templates";
import { openRegister } from "@/features/templates/test/register-page";
import { button, follow, resumeAt, tap, tapInSheet } from "@/test/actions";
import { fill } from "@/test/fields";
import { offline } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const QUESTION = "¿Borrar «Café»?";
const EVERYTHING_SENT = "Ya se envió todo.";

/** Un Café que sí llegó, sin que el teléfono lo sepa, abierto en Movimientos. */
async function openArrived() {
  const api = openRegister();
  api.loseNextAnswer();
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");
  await follow("Movimientos");
  await follow(/^Café/);
  await button("Borrar gasto");
  return api;
}

/** Lo borra y vuelve a Registrar, donde se vería por enviar. */
async function deleteIt() {
  await tap("Borrar gasto");
  await tapInSheet(QUESTION, "Borrar gasto");
}

test("el que se borra en Movimientos no se crea otra vez, aunque aquí siguiera por enviar", async () => {
  const { bodies, stored } = await openArrived();
  await deleteIt();
  await screen.findByText("Se borró «Café»");

  resumeAt(NOON);

  await waitFor(() => expect(screen.queryByText(/No incluye/)).toBeNull());
  expect(stored()).toEqual([]);
  expect(bodies("record")).toHaveLength(1);
});

test("borrarlo mientras se está mandando otra vez tampoco lo deja creado", async () => {
  const { bodies, holdNextRecord, stored } = await openArrived();
  const release = holdNextRecord();
  resumeAt(NOON);
  await waitFor(() => expect(bodies("record")).toHaveLength(2));
  await deleteIt();

  release();

  expect(await screen.findByText("Se borró «Café»")).toBeTruthy();
  expect(stored()).toEqual([]);
});

test("si no se pudo borrar, se queda como está y ya no cuenta como por enviar", async () => {
  const { answerNext, stored } = await openArrived();
  answerNext("unrecord", offline);

  await deleteIt();

  expect(await screen.findByText(/^No se borró «Café»\./)).toBeTruthy();
  expect(screen.queryByText(/No incluye/)).toBeNull();
  expect(stored()).toHaveLength(1);
});

test("«Deshacer» el borrado lo regresa, y se queda", async () => {
  const { stored } = await openArrived();
  await deleteIt();

  await tap("Deshacer");

  await waitFor(() => expect(stored()).toHaveLength(1));
  resumeAt(NOON);
  await waitFor(() => expect(screen.queryByText("Deshaciendo…")).toBeNull());
  expect(stored()).toEqual([expect.objectContaining({ name: "Café" })]);
});

test("el que se edita en Movimientos se queda como se editó, y no sale como rechazado", async () => {
  const { stored, router } = await openArrived();
  await fill("Monto", "80");
  await tap("Guardar");
  await waitFor(() => expect(stored()).toEqual([expect.objectContaining({ cents: 8_000 })]));
  await router.navigate("/registrar");

  resumeAt(NOON);

  expect(await screen.findByText(EVERYTHING_SENT)).toBeTruthy();
  expect(stored()).toEqual([expect.objectContaining({ cents: 8_000 })]);
});
