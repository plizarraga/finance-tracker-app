/** La respuesta guardada cuadraba al darla: `saveAccountCheck` deja iguales las dos horas solo entonces. `ca` es la respuesta. */
export const ANSWER_RECONCILED = "COALESCE(ca.reconciled_at = ca.updated_at, 0)";
