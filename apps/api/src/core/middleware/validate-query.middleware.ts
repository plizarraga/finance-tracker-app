import { validator } from "hono/validator";
import type { ZodType } from "zod";
import { errorBody } from "../errors/api-error.ts";

/** Valida los parámetros de la URL con un esquema de `contract`. */
export const validateQuery = <T>(schema: ZodType<T>) =>
  validator("query", (value: unknown, c) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : c.json(errorBody(400), 400);
  });
