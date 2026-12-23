import {
  createMovementSchema,
  listMovementsSchema,
  movementTotalsQuerySchema,
  updateMovementSchema,
} from "contract";
import { Hono } from "hono";
import { validateJson } from "../../core/middleware/validate-json.middleware.ts";
import { validateQuery } from "../../core/middleware/validate-query.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findMovements, sumMovements } from "./movements.repository.ts";
import { createMovement, editMovement, removeMovement } from "./movements.service.ts";

export const movementsRoutes = new Hono<SessionEnv>()
  .get("/", validateQuery(listMovementsSchema), async (c) =>
    c.json(await findMovements(c.env.DB, c.var.user.id, c.req.valid("query"))),
  )
  .get("/totals", validateQuery(movementTotalsQuerySchema), async (c) =>
    c.json({ totals: await sumMovements(c.env.DB, c.var.user.id, c.req.valid("query")) }),
  )
  .post("/", validateJson(createMovementSchema), async (c) => {
    const { created, movement } = await createMovement(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(movement, created ? 201 : 200);
  })
  .put("/:id", validateJson(updateMovementSchema), async (c) =>
    c.json(await editMovement(c.env.DB, c.var.user.id, c.req.param("id"), c.req.valid("json"))),
  )
  .delete("/:id", async (c) => {
    await removeMovement(c.env.DB, c.var.user.id, c.req.param("id"));
    return c.body(null, 204);
  });
