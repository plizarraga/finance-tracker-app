import {
  createMovementSchema,
  exportMovementsSchema,
  listMovementsSchema,
  movementTotalsQuerySchema,
  updateMovementSchema,
} from "contract";
import { Hono } from "hono";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { exportMovements } from "./movement-export.ts";
import { findMovements, sumMovements } from "./movements.repository.ts";
import { createMovement, editMovement, removeMovement } from "./movements.service.ts";

export const movementsRoutes = new Hono<SessionEnv>()
  .get("/", validate("query", listMovementsSchema), async (c) =>
    c.json(await findMovements(c.env.DB, c.var.user.id, c.req.valid("query"))),
  )
  .get("/totals", validate("query", movementTotalsQuerySchema), async (c) =>
    c.json({ totals: await sumMovements(c.env.DB, c.var.user.id, c.req.valid("query")) }),
  )
  .get("/export", validate("query", exportMovementsSchema), async (c) =>
    c.body(await exportMovements(c.env.DB, c.var.user.id, c.req.valid("query")), 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="movimientos.csv"',
    }),
  )
  .post("/", validate("json", createMovementSchema), async (c) => {
    const { created, movement } = await createMovement(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(movement, created ? 201 : 200);
  })
  .put("/:id", validateId, validate("json", updateMovementSchema), async (c) =>
    c.json(
      await editMovement(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .delete("/:id", validateId, async (c) => {
    await removeMovement(c.env.DB, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  });
