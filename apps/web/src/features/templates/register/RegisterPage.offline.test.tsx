import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, resumeAt, sheetOptions, tap } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, offline } from "@/test/stub-api";
import { NOON, PHONE_DUE, RENT_SOON, TODAY } from "../test/december-templates.ts";
import { openRegister, rowsIn } from "../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Lo que se acaba de tocar no se mueve de lugar durante un segundo. */
const AFTER_HOLD = { timeout: 3_000 };

/** Registrar ya abierto, y después se corta la red. */
async function openOffline() {
  const api = openRegister();
  await button(/^Celular/);
  // Lo que se ve ya quedó en el teléfono: así se puede cerrar y volver a abrir.
  await waitFor(() => {
    if (!JSON.stringify(localStorage).includes("Despensa")) throw new Error("Aún no se guarda");
  });
  api.disconnect();
  return api;
}

test("sin red dice que quedó en el teléfono, no que se guardó", async () => {
  await openOffline();

  await tap(/^Café/);

  expect(await screen.findByText("Café, $57.50 quedó en el teléfono")).toBeTruthy();
  expect(screen.queryByText(/guardado$/)).toBeNull();
});

test("al volver la red se envía solo, una vez", async () => {
  const { bodies, stored, reconnect } = await openOffline();
  await tap(/^Café/);
  await screen.findByText("Sin conexión. 1 se va a enviar después.");

  reconnect();

  expect(await screen.findByText("Ya se envió todo.")).toBeTruthy();
  expect(stored()).toEqual([bodies("record")[0]]);
  expect(bodies("record")).toHaveLength(1);
});

test("dice cuántos se van a enviar después", async () => {
  await openOffline();
  await tap(/^Café/);

  await tap(/^Celular/);

  expect(await screen.findByText("Sin conexión. 2 se van a enviar después.")).toBeTruthy();
});

test("sin nada por enviar, dice que lo que se registre se va a enviar después", async () => {
  const { disconnect } = openRegister();
  await button(/^Celular/);
  disconnect();

  resumeAt(NOON);

  expect(
    await screen.findByText("Sin conexión. Lo que registres se va a enviar después."),
  ).toBeTruthy();
});

test("si la app se cerró sin red, se envía al abrirla, con la fecha del día en que se registró", async () => {
  const { router, stored, reconnect } = await openOffline();
  await tap(/^Café/);
  await screen.findByText("Sin conexión. 1 se va a enviar después.");
  router.unmount();
  vi.setSystemTime(new Date("2026-12-23T08:00:00"));
  reconnect();

  openApp("/registrar");

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([expect.objectContaining({ name: "Café", date: TODAY })]);
});

test("al volver a la app se envía, aunque el teléfono no avise que hay red", async () => {
  const { answerNext, stored } = openRegister();
  answerNext("record", offline);
  await tap(/^Café/);
  await screen.findByText(/quedó en el teléfono/);

  resumeAt(NOON);

  await waitFor(() => expect(stored()).toHaveLength(1));
});

test("si se perdió la respuesta, manda exactamente lo mismo y queda uno", async () => {
  const { bodies, stored, loseNextAnswer, reconnect } = openRegister();
  loseNextAnswer();
  await tap(/^Café/);
  await screen.findByText(/quedó en el teléfono/);
  vi.setSystemTime(new Date("2026-12-23T00:05:00"));

  reconnect();
  await screen.findByText("Ya se envió todo.");

  const [first] = bodies("record");
  expect(bodies("record")).toEqual([first, first]);
  expect(stored()).toEqual([first]);
});

test("si la app se cerró a medio envío, al abrirla manda lo mismo", async () => {
  const { router, bodies, holdNextRecord } = openRegister();
  holdNextRecord();
  await tap(/^Café/);
  await waitFor(() => expect(bodies("record")).toHaveLength(1));
  router.unmount();

  openApp("/registrar");

  await waitFor(() => expect(bodies("record")).toHaveLength(2));
  const [first] = bodies("record");
  expect(bodies("record")).toEqual([first, first]);
});

test("si llegó, se perdió la respuesta y se cerró la app, al abrirla no se duplica", async () => {
  const { router, bodies, stored, loseNextAnswer } = openRegister();
  loseNextAnswer();
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");
  router.unmount();

  openApp("/registrar");

  expect(await screen.findByText("Ya se envió todo.")).toBeTruthy();
  expect(bodies("record")).toHaveLength(2);
  expect(stored()).toHaveLength(1);
});

test("la que se registra de un toque y no se acepta se queda con su motivo", async () => {
  const { answerNext } = openRegister();
  answerNext("record", () => fail(409, "Diciembre ya está cerrado.", "month_closed"));
  await tap(/^Café/);

  await tap("1 no se pudo enviar.");

  expect(await sheetOptions("Por enviar")).toEqual([
    expect.stringMatching(/^Café.*Diciembre ya está cerrado\./),
  ]);
});

test("lo que ya había llegado y se corrigió en otro lado se queda como está", async () => {
  const { answerNext, bodies, reconnect } = openRegister();
  answerNext("record", offline);
  await tap(/^Café/);
  await screen.findByText(/quedó en el teléfono/);
  answerNext("record", () => fail(409, "Ese id ya se usó.", "id_already_used"));

  reconnect();

  expect(await screen.findByText("Ya se envió todo.")).toBeTruthy();
  expect(bodies("update")).toEqual([]);
});

test("un fallo del servidor también se queda en el teléfono y se reintenta", async () => {
  const { answerNext, stored } = openRegister();
  answerNext("record", () => fail(503, "No disponible."));
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");

  resumeAt(NOON);

  await waitFor(() => expect(stored()).toHaveLength(1));
});

test("sin red, la que tocaba pasa a su siguiente fecha", async () => {
  await openOffline();
  await tap(/^Celular/);
  await screen.findByText(/quedó en el teléfono/);

  await waitFor(async () => expect(await rowsIn("Plantillas")).toHaveLength(3), AFTER_HOLD);

  expect((await button(/^Celular/)).textContent).toContain("22 ene 2027");
  expect(screen.queryByRole("region", { name: "Te toca" })).toBeNull();
});

test("al abrir otra vez sin red, la que se registró no vuelve a tocar", async () => {
  const { router } = await openOffline();
  await tap(/^Celular/);
  await screen.findByText(/quedó en el teléfono/);
  router.unmount();

  openApp("/registrar");

  expect((await button(/^Celular/)).textContent).toContain("22 ene 2027");
  expect(screen.queryByRole("region", { name: "Te toca" })).toBeNull();
});

test("ya enviada, no vuelve a tocar aunque la lista tarde en actualizarse", async () => {
  const { answerNext, stored, goDown } = openRegister();
  answerNext("record", offline);
  await tap(/^Celular/);
  await screen.findByText(/quedó en el teléfono/);
  goDown();

  resumeAt(NOON);

  await waitFor(() => expect(stored()).toHaveLength(1));
  await waitFor(async () => expect(await rowsIn("Plantillas")).toHaveLength(3), AFTER_HOLD);
  expect((await button(/^Celular/)).textContent).toContain("22 ene 2027");
});

const RENT_ADVANCED = "RentaNóminaGasto, −$8,00029 ene 2027";

test("adelantada sin red, ya no toca al llegar su día, y se envía con la fecha que cumplió", async () => {
  const { disconnect, reconnect, stored } = openRegister([RENT_SOON]);
  await button(/^Renta/);
  disconnect();
  await tap(/^Renta/);
  await screen.findByText("Renta, $8,000 quedó en el teléfono. Es la del 29 de diciembre");
  resumeAt(new Date("2026-12-29T12:00:00"));

  await waitFor(
    async () => expect(await rowsIn("Plantillas")).toEqual([RENT_ADVANCED]),
    AFTER_HOLD,
  );
  expect(screen.queryByRole("region", { name: "Te toca" })).toBeNull();
  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([
    expect.objectContaining({ date: TODAY, templateDueDate: "2026-12-29" }),
  ]);
});

test("«Deshacer» una adelantada la regresa a la fecha que tenía", async () => {
  const { disconnect } = openRegister([RENT_SOON]);
  await button(/^Renta/);
  disconnect();
  await tap(/^Renta/);
  await waitFor(
    async () => expect(await rowsIn("Plantillas")).toEqual([RENT_ADVANCED]),
    AFTER_HOLD,
  );

  await tap("Deshacer");

  await waitFor(
    async () => expect(await rowsIn("Plantillas")).toEqual(["RentaNóminaGasto, −$8,00029 dic"]),
    AFTER_HOLD,
  );
});

test("registrarla dos veces seguidas cumple cada fecha una sola vez", async () => {
  const { stored, reconnect } = await openOffline();
  await tap(/^Celular/);
  await waitFor(async () => expect(await rowsIn("Plantillas")).toHaveLength(3), AFTER_HOLD);
  resumeAt(new Date("2027-01-22T12:00:00"));
  await rowsIn("Te toca");
  await tap(/^Celular/);
  await screen.findByText("Sin conexión. 2 se van a enviar después.");

  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(2));
  expect(stored()).toEqual([
    expect.objectContaining({ templateId: PHONE_DUE.id, templateDueDate: TODAY }),
    expect.objectContaining({ templateId: PHONE_DUE.id, templateDueDate: "2027-01-22" }),
  ]);
});

test("«Deshacer» antes de enviarlo borra el que nunca llegó, y la cuenta queda igual", async () => {
  const { bodies, stored, reconnect } = await openOffline();
  await tap(/^Café/);
  await screen.findByText("Sin conexión. 1 se va a enviar después.");

  await tap("Deshacer");
  await screen.findByText("Sin conexión. Lo que registres se va a enviar después.");
  reconnect();

  await waitFor(() => expect(bodies("unrecord")).toHaveLength(1));
  expect(bodies("record")).toEqual([]);
  expect(stored()).toEqual([]);
});

test("«Deshacer» el que esperaba su turno lo quita sin mandar nada de él", async () => {
  const { bodies, stored, reconnect } = await openOffline();
  await tap(/^Celular/);
  await tap(/^Café/);
  await screen.findByText("Sin conexión. 2 se van a enviar después.");

  await tap("Deshacer");
  await screen.findByText("Sin conexión. 1 se va a enviar después.");
  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(bodies("unrecord")).toEqual([]);
  expect(stored()).toEqual([expect.objectContaining({ name: "Celular" })]);
});
