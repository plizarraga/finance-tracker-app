import type { D1Database, Fetcher } from "@cloudflare/workers-types";

export type Env = {
  ENVIRONMENT: "local" | "staging" | "production";
  /** Lo pone el despliegue con `--var`; en local vale «local». */
  COMMIT_SHA?: string;
  BETTER_AUTH_SECRET: string;
  DB: D1Database;
  ASSETS: Fetcher;
};

export type AppEnv = { Bindings: Env };
