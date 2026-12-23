import { idSchema } from "contract";
import { validator } from "hono/validator";
import { z, type ZodType } from "zod";
import { errorBody } from "../errors/api-error.ts";

/**
 * Valida una parte de la petición con un esquema de `contract`. Un cuerpo que no es JSON llega como `{}`.
 * `status` es lo que responde si no es válida.
 */
export const validate = <Target extends "json" | "query" | "param", T>(
  target: Target,
  schema: ZodType<T>,
  status: 400 | 404 = 400,
) =>
  validator(target, (value: unknown, c) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : c.json(errorBody(status), status);
  });

/** El `:id` de la ruta, en minúsculas como se guarda. Lo que no es un UUID no existe: responde 404. */
export const validateId = validate("param", z.object({ id: idSchema }), 404);
