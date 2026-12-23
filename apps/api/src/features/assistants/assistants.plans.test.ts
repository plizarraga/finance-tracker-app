import { env } from "cloudflare:workers";
import { uniqueId } from "contract/test";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { findScans, queriesOn, recordQueries } from "../../test/record-queries.ts";
import { type Recorded, recorderOf } from "../mcp/test/recorder.ts";
import { createLedger } from "../movements/test/ledger.ts";
import { templatesOf } from "../templates/test/templates-of.ts";

const TABLES = ["assistants", "assistant_changes", "movements", "templates"];
/** Con los alias que usan sus consultas. `a` también es el de las cuentas, que son pocas. */
const TABLES_AND_ALIASES = [...TABLES, "h", "m", "t"];

test("registrar, corregir, deshacer y leer el historial no recorren una tabla completa", async () => {
  const { db, queries } = recordQueries(env.DB);
  const my = await createLedger(await signedInClient("ana", db));
  const { id } = await templatesOf(my).createMonthly("2026-03-31");
  const mcp = await recorderOf(my, { db });
  queries.clear();

  const { body } = await mcp.use<Recorded>("record_with_template", {
    idempotency_key: uniqueId(),
    template_id: id,
  });
  const { body: corrected } = await mcp.correct(body.movement.id, { name: "Otro" });
  const undone = [await mcp.undo(corrected.change_id), await mcp.undo(body.change_id)];
  const { nextCursor } = await mcp.changes({ limit: "1" });
  await mcp.changes({ cursor: nextCursor ?? "" });
  await mcp.changes({ assistantId: mcp.id });
  await mcp.changes({ assistantId: mcp.id, cursor: nextCursor ?? "" });
  const own = queriesOn(queries, TABLES);

  expect(undone.map(({ isError }) => isError)).toEqual([false, false]);
  expect(own.size).toBeGreaterThan(10);
  expect(await findScans(env.DB, own, TABLES_AND_ALIASES)).toEqual([]);
});
