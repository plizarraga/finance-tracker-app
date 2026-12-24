/** Lo que `apps/api/scripts/deploy.ts` pasa al construir. Faltan en cualquier otro build. */
interface ImportMetaEnv {
  readonly VITE_APP_ENVIRONMENT?: string;
  readonly VITE_APP_COMMIT?: string;
  readonly VITE_APP_VERSION?: string;
}
