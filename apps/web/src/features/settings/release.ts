const NAMES: Record<string, string> = { staging: "Staging", production: "Producción" };

/**
 * Lo que corre en este dispositivo. Lo graba `apps/api/scripts/deploy.ts` al construir la web, y no se le pregunta al
 * servidor: puede ir adelante mientras no se acepte la actualización. Un build que no es de un despliegue dice «Local».
 */
export function releaseLine(): string {
  const { VITE_APP_ENVIRONMENT, VITE_APP_COMMIT, VITE_APP_VERSION } = import.meta.env;
  const name = NAMES[VITE_APP_ENVIRONMENT ?? ""];
  if (!name) return "Local";
  // De «v1.0.0+3» va solo el tag: el commit ya dice cuál es.
  const [tag] = (VITE_APP_VERSION ?? "").split("+");
  return [name, tag, VITE_APP_COMMIT].filter(Boolean).join(" · ");
}
