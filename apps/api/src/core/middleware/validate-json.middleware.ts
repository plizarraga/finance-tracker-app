import { validator } from "hono/validator";
import type { ZodType } from "zod";
import { errorBody } from "../errors/api-error.ts";

/** Valida el cuerpo con un esquema de `contract`. Un cuerpo que no es JSON llega como `{}`. */
export const validateJson = <T>(schema: ZodType<T>) =>
  validator("json", (value: unknown, c) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : c.json(errorBody(400), 400);
  });
