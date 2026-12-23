import { buildPlan, type ImportSource } from "./plan.ts";

/** El plan de una exportación que debe estar bien. */
export function planOf(input: ImportSource) {
  const { plan, errors } = buildPlan(input);
  if (!plan) throw new Error(`La exportación de prueba tiene errores:\n${errors.join("\n")}`);
  return plan;
}

/** Lo que sale de una exportación, buena o mala, con los errores en un solo texto. */
export function resultOf(input: ImportSource) {
  const { plan, errors } = buildPlan(input);
  return { plan, errors: errors.join("\n") };
}
