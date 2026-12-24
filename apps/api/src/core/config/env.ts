import type { D1Database, Fetcher } from "@cloudflare/workers-types";

export type Env = {
  ENVIRONMENT: "local" | "staging" | "production";
  /** Lo pone el despliegue con `--var`; en local vale «local». */
  COMMIT_SHA?: string;
  /** También del despliegue: «v1.0.0», o «v1.0.0+3» con 3 commits más. Falta si no hay ningún tag. */
  APP_VERSION?: string;
  BETTER_AUTH_SECRET: string;
  /** Los avisos push. Opcionales: si falta alguna, la app funciona sin avisos (`readVapid`). */
  VAPID_PUBLIC_KEY?: string | undefined;
  VAPID_PRIVATE_KEY?: string | undefined;
  VAPID_SUBJECT?: string | undefined;
  DB: D1Database;
  ASSETS: Fetcher;
};

export type AppEnv = { Bindings: Env };
