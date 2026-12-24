const NAMES: Record<string, string> = { staging: "Staging", production: "Producción" };

/**
 * Lo que corre en este dispositivo. Lo graba `apps/api/scripts/deploy.ts` al construir la web, y no se le pregunta al
 * servidor: puede ir adelante mientras no se acepte la actualización. Un build que no es de un despliegue dice «Local».
 */
export function readRelease() {
  const { VITE_APP_ENVIRONMENT, VITE_APP_COMMIT, VITE_APP_VERSION } = import.meta.env;
  const name = NAMES[VITE_APP_ENVIRONMENT ?? ""];
  if (!name) return { isStaging: false, line: "Local" };
  const parts = [name, VITE_APP_VERSION && versionPhrase(VITE_APP_VERSION), VITE_APP_COMMIT];
  return { isStaging: VITE_APP_ENVIRONMENT === "staging", line: parts.filter(Boolean).join(" · ") };
}

/** «v1.0.0+3» son 3 commits después de v1.0.0. */
function versionPhrase(version: string): string {
  const [tag = "", ahead] = version.split("+");
  return ahead ? `${tag} + ${ahead} ${ahead === "1" ? "cambio" : "cambios"}` : tag;
}
