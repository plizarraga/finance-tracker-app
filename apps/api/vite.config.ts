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
          // El par de ejemplo del RFC 8291: es público, no protege nada.
          VAPID_PUBLIC_KEY:
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
          VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
          VAPID_SUBJECT: "https://app.example.com",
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
