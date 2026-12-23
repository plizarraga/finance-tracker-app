import { buildPlan, type ImportSource } from "./plan.ts";

/** El plan de una exportación que debe estar bien. */
export function planOf(input: ImportSource) {
  const { plan, errors } = buildPlan(input);
  if (!plan) throw new Error(`La exportación de prueba tiene errores:\n${errors.join("\n")}`);
  return plan;
}

/** Los errores de una exportación que no debe pasar. */
export function errorsOf(input: ImportSource) {
  const { plan, errors } = buildPlan(input);
  if (plan) throw new Error("La exportación de prueba pasó sin errores");
  return errors.join("\n");
}
