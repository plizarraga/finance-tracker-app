import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

// Las pruebas corren dentro de workerd, contra una D1 local con las migraciones reales.
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "secreto-solo-para-pruebas-0123456789abcdef",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
        assets: { directory: "./src/test/assets" },
      },
    })),
  ],
  test: {
    include: ["{src,scripts}/**/*.test.ts"],
    setupFiles: ["contract/test/seed", "./src/test/setup.ts"],
  },
});
