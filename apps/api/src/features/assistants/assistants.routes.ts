import {
  changeTokenSchema,
  createAssistantSchema,
  idSchema,
  listAssistantChangesSchema,
  updateAssistantSchema,
} from "contract";
import { Hono } from "hono";
import { z } from "zod";
import { PERSON } from "../../core/audit/audit.ts";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findChanges } from "./assistant-changes.repository.ts";
import { undoChange } from "./assistant-records.service.ts";
import { findAssistants } from "./assistants.repository.ts";
import {
  changeToken,
  createAssistant,
  editAssistant,
  removeAssistant,
  revokeAssistant,
} from "./assistants.service.ts";

const validateChange = validate("param", z.object({ id: idSchema, changeId: idSchema }), 404);

export const assistantsRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ assistants: await findAssistants(c.env.DB, c.var.user.id) }))
  .post("/", validate("json", createAssistantSchema), async (c) => {
    const { created, ...body } = await createAssistant(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(body, created ? 201 : 200);
  })
  .get("/changes", validate("query", listAssistantChangesSchema), async (c) =>
    c.json(await findChanges(c.env.DB, c.var.user.id, c.req.valid("query"))),
  )
  .patch("/:id", validateId, validate("json", updateAssistantSchema), async (c) =>
    c.json(
      await editAssistant(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .delete("/:id", validateId, async (c) => {
    await removeAssistant(c.env.DB, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  })
  .post("/:id/token", validateId, validate("json", changeTokenSchema), async (c) =>
    c.json(
      await changeToken(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .post("/:id/revoke", validateId, async (c) =>
    c.json(await revokeAssistant(c.env.DB, c.var.user.id, c.req.valid("param").id)),
  )
  .post("/:id/changes/:changeId/undo", validateChange, async (c) => {
    const { id, changeId } = c.req.valid("param");
    const { alreadyUndone } = await undoChange(
      c.env.DB,
      { id, userId: c.var.user.id },
      changeId,
      PERSON,
    );
    return c.json({ alreadyUndone });
  });
