import { uniqueId } from "contract/test";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createMarchClosing } from "../closings/test/march-closing.ts";
import { type Recorder, recorderOf } from "../mcp/test/recorder.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createAssistants } from "./test/assistants.ts";

/** Mediodía del 2 de abril en Hermosillo. */
const NOW = new Date("2026-04-02T19:00:00Z");

let my: Ledger;
let mcp: Recorder;
let app: ReturnType<typeof createAssistants>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  my = await createLedger(await signedInClient("ana"), {
    Débito: 100_000,
    Efectivo: 20_000,
    Tarjeta: -30_000,
  });
  mcp = await recorderOf(my, { timeZone: "America/Hermosillo" });
  app = createAssistants(my.client);
  return () => vi.useRealTimers();
});

test("la persona deshace un alta del asistente: el movimiento se borra y el saldo regresa", async () => {
  const { change_id } = await mcp.recorded();

  const res = await app.undo(mcp.id, change_id);

  expect(res).toEqual({ status: 200, body: { alreadyUndone: false } });
  expect(await my.names()).toEqual([]);
  expect(await my.balances()).toMatchObject({ Débito: 100_000 });
});

test("la persona deshace una corrección: el movimiento queda como estaba", async () => {
  const { body: before } = await my.create(my.expense({ name: "Tacos" }));
  const { body: corrected } = await mcp.correct(before.id, { name: "Cena", amount: "9.99" });

  await app.undo(mcp.id, corrected.change_id);

  const { movements } = await my.page();
  expect(movements).toEqual([before]);
});

test("lo de un asistente eliminado conserva su nombre y se puede deshacer", async () => {
  const { change_id } = await mcp.recorded();
  await app.edit(mcp.id, { name: "Claude" });
  await app.revoke(mcp.id);
  await app.remove(mcp.id);

  const res = await app.undo(mcp.id, change_id);

  expect(res.status).toBe(200);
  expect(await my.names()).toEqual([]);
  expect((await app.changes({ assistantId: mcp.id })).changes).toMatchObject([
    { id: change_id, assistantName: "Claude", undoneAt: NOW.getTime() },
  ]);
});

test("deshacer deja el cambio marcado en el historial", async () => {
  const { change_id } = await mcp.recorded();

  await app.undo(mcp.id, change_id);

  const { changes } = await app.changes();
  expect(changes).toMatchObject([{ id: change_id, undoneAt: NOW.getTime() }]);
});

test("deshacer dos veces lo dice y no cambia nada más", async () => {
  const { body: before } = await my.create(my.expense({ name: "Tacos" }));
  const { body: corrected } = await mcp.correct(before.id, { name: "Cena" });
  await app.undo(mcp.id, corrected.change_id);
  await my.edit(before.id, my.expense({ name: "Mío" }));
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));

  const res = await app.undo(mcp.id, corrected.change_id);

  const { changes } = await app.changes();
  expect(res).toEqual({ status: 200, body: { alreadyUndone: true } });
  expect(await my.names()).toEqual(["Mío"]);
  expect(changes).toMatchObject([{ undoneAt: NOW.getTime() }]);
});

test("también se deshace lo de un asistente desconectado", async () => {
  const { change_id } = await mcp.recorded();
  await app.revoke(mcp.id);

  const res = await app.undo(mcp.id, change_id);

  expect(res.status).toBe(200);
  expect(await my.names()).toEqual([]);
});

test("lo que cambió después no se deshace", async () => {
  const { change_id, movement } = await mcp.recorded();
  await my.edit(movement.id, my.expense({ name: "Mío" }));

  const res = await app.undo(mcp.id, change_id);

  expect(res).toMatchObject(failsWith(409, "movement_changed_later"));
  expect(await my.names()).toEqual(["Mío"]);
});

test("lo de un mes cerrado no se deshace", async () => {
  const { change_id } = await mcp.recorded({ date: "2026-03-10" });
  await (await createMarchClosing(my, 500_000)).closeAll();

  const res = await app.undo(mcp.id, change_id);

  expect(res).toMatchObject(failsWith(422, "month_closed"));
  expect(await my.names()).toEqual(["Tacos"]);
});

test("un alta que la persona ya borró no se deshace", async () => {
  const { change_id, movement } = await mcp.recorded();
  await my.remove(movement.id);

  const res = await app.undo(mcp.id, change_id);

  expect(res).toMatchObject(failsWith(409, "movement_gone"));
});

test("otra persona no deshace lo de un asistente ajeno", async () => {
  const { change_id } = await mcp.recorded();
  const beto = createAssistants(await signedInClient("beto"));

  const res = await beto.undo(mcp.id, change_id);

  expect(res).toMatchObject(failsWith(404, "change_not_found"));
  expect(await my.names()).toEqual(["Tacos"]);
});

test("un cambio que no existe no se deshace", async () => {
  const res = await app.undo(mcp.id, uniqueId());

  expect(res).toMatchObject(failsWith(404, "change_not_found"));
});

test("el historial de un solo asistente no trae lo de los demás, tampoco al pasar de página", async () => {
  await mcp.recorded({ name: "Primero" });
  const other = await recorderOf(my);
  vi.setSystemTime(new Date("2026-04-02T20:00:00Z"));
  await other.recorded({ name: "Ajeno" });
  vi.setSystemTime(new Date("2026-04-02T21:00:00Z"));
  await mcp.recorded({ name: "Segundo" });

  const first = await app.changes({ assistantId: mcp.id, limit: "1" });
  const second = await app.changes({
    assistantId: mcp.id,
    limit: "1",
    cursor: first.nextCursor ?? "",
  });

  expect(first.changes).toMatchObject([{ after: { name: "Segundo" } }]);
  expect(second).toMatchObject({ changes: [{ after: { name: "Primero" } }], nextCursor: null });
});
