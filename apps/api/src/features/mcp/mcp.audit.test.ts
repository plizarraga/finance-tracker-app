import { uniqueId } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";
import { createAssistants } from "../assistants/test/assistants.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type Recorder, recorderOf } from "./test/recorder.ts";

let my: Ledger;
let claude: Recorder;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
  claude = await recorderOf(my);
});

const byClaude = () => `assistant:${claude.id}`;

test("lo que registra y corrige un asistente queda a su nombre", async () => {
  const { result: id, added } = await auditedBy(my.client, async () => {
    const { movement } = await claude.recorded();
    await claude.correct(movement.id, { amount: "200.00" });
    return movement.id;
  });

  expect(added).toMatchObject([
    { who: byClaude(), what: "movement.create", id, before: null, after: { cents: 12_345 } },
    {
      who: byClaude(),
      what: "movement.edit",
      id,
      before: { cents: 12_345 },
      after: { cents: 20_000 },
    },
  ]);
});

test("repetir su petición con la misma clave no agrega fila", async () => {
  const expense = claude.expense();
  await claude.record(expense);

  const { result, added } = await auditedBy(my.client, () => claude.record(expense));

  expect(result.body.already_recorded).toBe(true);
  expect(added).toEqual([]);
});

test("una petición que se rechaza no agrega fila", async () => {
  const { result, added } = await auditedBy(my.client, () =>
    claude.record({ category_id: uniqueId() }),
  );

  expect(result.isError).toBe(true);
  expect(added).toEqual([]);
});

/** Quién deshace el cambio: el propio asistente o la persona, desde la app. */
test.each([
  ["el asistente", byClaude, (changeId: string) => claude.undo(changeId)],
  [
    "la persona",
    () => "person",
    (changeId: string) => createAssistants(my.client).undo(claude.id, changeId),
  ],
])("si deshace %s, queda a su nombre, y repetirlo no agrega fila", async (_who, who, undo) => {
  const { change_id: created, movement } = await claude.recorded();
  const { body: corrected } = await claude.correct(movement.id, { amount: "200.00" });

  const { added } = await auditedBy(my.client, async () => {
    await undo(corrected.change_id);
    await undo(created);
    await undo(created);
  });

  const base = { who: who(), what: "movement.undo", id: movement.id };
  expect(added).toMatchObject([
    { ...base, before: { cents: 20_000 }, after: { cents: 12_345 } },
    { ...base, before: { cents: 12_345 }, after: null },
  ]);
});

test("no poder deshacer un cambio no agrega fila", async () => {
  const { change_id, movement } = await claude.recorded();
  await my.edit(movement.id, my.expense({ cents: 1 }));

  const { result, added } = await auditedBy(my.client, () => claude.undo(change_id));

  expect(result.isError).toBe(true);
  expect(added).toEqual([]);
});
