import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, resumeAt, tap, title, typeAmount, typedAmount } from "@/test/actions";
import { fillStorage } from "@/test/full-storage";
import { offline } from "@/test/stub-api";
import { openCapture } from "../test/capture-page.ts";
import { GROCERIES, NOON, PHONE } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers().restoreAllMocks());

test("«Deshacer» lo borra y vuelve a lo tecleado", async () => {
  const { bodies } = await openCapture(GROCERIES);
  await typeAmount("99");
  await tap("Guardar");

  await tap("Deshacer");

  expect(await button("Guardar")).toBeTruthy();
  expect(await typedAmount()).toBe("$99");
  expect(bodies("unrecord")).toEqual([{ id: bodies("record")[0]?.id }]);
});

test("guardar otra vez después de deshacer registra otro movimiento", async () => {
  const { bodies } = await openCapture(PHONE);
  await tap("Guardar");
  await tap("Deshacer");

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  const [first, second] = bodies("record");
  expect(second).toEqual({ ...first, id: expect.any(String) });
  expect(second?.id).not.toBe(first?.id);
});

test("si tampoco cabe en el teléfono, sin red dice que no se guardó", async () => {
  const { answerNext } = await openCapture(PHONE);
  fillStorage();
  answerNext("record", offline);

  await tap("Guardar");

  expect((await screen.findByRole("alert")).textContent).toContain("No se guardó");
  expect(await button("Reintentar")).toBeTruthy();
});

test("«Reintentar» manda lo mismo, aunque ya sea otro día", async () => {
  const { bodies, answerNext } = await openCapture(PHONE);
  fillStorage();
  answerNext("record", offline);
  await tap("Guardar");
  await button("Reintentar");
  resumeAt(new Date("2026-12-23T00:05:00"));

  await tap("Reintentar");

  expect(await button("Listo")).toBeTruthy();
  const [first] = bodies("record");
  expect(first).toMatchObject({ date: "2026-12-22" });
  expect(bodies("record")).toEqual([first, first]);
});

test("dos toques en Guardar son uno", async () => {
  const { bodies } = await openCapture(PHONE);
  const save = await button("Guardar");

  fireEvent.click(save);
  fireEvent.click(save);

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toHaveLength(1);
});

test("si se sale mientras guarda, el aviso lo dice en Registrar", async () => {
  const { router, holdNextRecord } = await openCapture(PHONE);
  holdNextRecord();
  await tap("Guardar");

  await router.navigate(-1);

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(await screen.findByText("Guardando…")).toBeTruthy();
});

test("el resultado de lo que quedó guardándose se ve en Registrar, y se puede deshacer", async () => {
  const { router, bodies, holdNextRecord } = await openCapture(PHONE);
  const release = holdNextRecord();
  await tap("Guardar");
  await router.navigate(-1);
  await title("¿Qué registras?");

  release();

  expect(await screen.findByText("Celular, $300 guardado")).toBeTruthy();
  expect(await button("Deshacer")).toBeTruthy();
  expect(bodies("record")).toHaveLength(1);
});
