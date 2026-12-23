import type { D1Migration } from "@cloudflare/vitest-plugin";
import type { Env } from "../src/core/config/env.ts";
import type worker from "../src/index.ts";

declare global {
  namespace Cloudflare {
    interface Env extends AppBindings {
      TEST_MIGRATIONS: D1Migration[];
    }
    interface GlobalProps {
      mainModule: { default: typeof worker };
    }
  }
}

type AppBindings = Env;
