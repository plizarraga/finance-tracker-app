import { createCategorySchema, updateCategorySchema } from "contract";
import { Hono } from "hono";
import { validate, validateId } from "../../core/middleware/validate.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findCategories } from "./categories.repository.ts";
import { setCategoryArchived, createCategory, editCategory } from "./categories.service.ts";

export const categoriesRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ categories: await findCategories(c.env.DB, c.var.user.id) }))
  .post("/", validate("json", createCategorySchema), async (c) => {
    const { created, category } = await createCategory(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(category, created ? 201 : 200);
  })
  .patch("/:id", validateId, validate("json", updateCategorySchema), async (c) =>
    c.json(
      await editCategory(c.env.DB, c.var.user.id, c.req.valid("param").id, c.req.valid("json")),
    ),
  )
  .post("/:id/archive", validateId, async (c) =>
    c.json(await setCategoryArchived(c.env.DB, c.var.user.id, c.req.valid("param").id, true)),
  )
  .post("/:id/restore", validateId, async (c) =>
    c.json(await setCategoryArchived(c.env.DB, c.var.user.id, c.req.valid("param").id, false)),
  );
