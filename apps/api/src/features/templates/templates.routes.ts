import { createTemplateSchema, skipTemplateSchema, updateTemplateSchema } from "contract";
import { Hono } from "hono";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { deleteTemplate, findTemplates } from "./templates.repository.ts";
import { createTemplate, editTemplate, skipTemplate } from "./templates.service.ts";

export const templatesRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ templates: await findTemplates(c.env.DB, c.var.user.id) }))
  .post("/", validate("json", createTemplateSchema), async (c) => {
    const { created, template } = await createTemplate(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(template, created ? 201 : 200);
  })
  .put("/:id", validateId, validate("json", updateTemplateSchema), async (c) =>
    c.json(
      await editTemplate(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .delete("/:id", validateId, async (c) => {
    await deleteTemplate(c.env.DB, c.var.user.id, c.req.valid("param").id);
    return c.body(null, 204);
  })
  .post("/:id/skip", validateId, validate("json", skipTemplateSchema), async (c) => {
    const { dueDate } = c.req.valid("json");
    return c.json(await skipTemplate(c.env.DB, c.var.user.id, c.req.valid("param").id, dueDate));
  });
