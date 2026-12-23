import { createCategorySchema, updateCategorySchema } from "contract";
import { Hono } from "hono";
import { validateJson } from "../../core/middleware/validate-json.middleware.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { findCategories } from "./categories.repository.ts";
import { setCategoryArchived, createCategory, editCategory } from "./categories.service.ts";

export const categoriesRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json({ categories: await findCategories(c.env.DB, c.var.user.id) }))
  .post("/", validateJson(createCategorySchema), async (c) => {
    const { created, category } = await createCategory(
      c.env.DB,
      c.var.user.id,
      c.req.valid("json"),
    );
    return c.json(category, created ? 201 : 200);
  })
  .patch("/:id", validateJson(updateCategorySchema), async (c) =>
    c.json(await editCategory(c.env.DB, c.var.user.id, c.req.param("id"), c.req.valid("json"))),
  )
  .post("/:id/archive", async (c) =>
    c.json(await setCategoryArchived(c.env.DB, c.var.user.id, c.req.param("id"), true)),
  )
  .post("/:id/restore", async (c) =>
    c.json(await setCategoryArchived(c.env.DB, c.var.user.id, c.req.param("id"), false)),
  );
