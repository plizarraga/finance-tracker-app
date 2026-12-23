import { defineConfig } from "vite-plus";

// Lint y formato de todo el monorepo. Cada paquete tiene su propio `vite.config.ts` para build y pruebas.
const generated = ["**/dist/**", "**/.wrangler/**", "apps/api/migrations/**", "pnpm-lock.yaml"];

export default defineConfig({
  lint: {
    ignorePatterns: generated,
    plugins: ["typescript", "unicorn", "oxc", "react", "jsx-a11y"],
    categories: { correctness: "error" },
    options: { typeAware: true },
    // Pide `<output>` en vez de `role="status"`, y `<output>` no admite párrafos ni bloques dentro.
    rules: { "jsx-a11y/prefer-tag-over-role": "off" },
  },
  // Los documentos se escriben a mano, sin formato automático.
  fmt: { ignorePatterns: [...generated, "**/*.md"], printWidth: 100 },
});
