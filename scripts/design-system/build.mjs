/**
 * Arma `bundle.js` y `bundle.css` del Design System con los componentes de la app. Cuándo y cómo se suben:
 * docs/agents/design.md. La página del artifact trae React 18 y no tiene rutas ni sesión: `shims/` pone esas piezas.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, "../..");
const WEB = `${ROOT}/apps/web`;
const SRC = `${WEB}/src`;
const OUT = `${HERE}/.out`;

// Ya vienen con wrangler y con el plugin de Tailwind: así son las mismas versiones que usa la app.
const from = (file, name) => createRequire(createRequire(file).resolve(name));
const esbuild = from(`${ROOT}/apps/api/package.json`, "wrangler/package.json")("esbuild");
const tailwind = from(`${WEB}/package.json`, "@tailwindcss/vite");
const { compile, optimize } = tailwind("@tailwindcss/node");
const { Scanner } = tailwind("@tailwindcss/oxide");

const shim = (file) => `${HERE}/shims/${file}`;
const PACKAGES = {
  react: shim("react.js"),
  "react-dom": shim("react-dom.js"),
  "react-dom/client": shim("react-dom.js"),
  "react/jsx-runtime": shim("jsx-runtime.js"),
  "react/jsx-dev-runtime": shim("jsx-runtime.js"),
  "react-router": shim("react-router.tsx"),
  "virtual:pwa-register/react": shim("pwa.ts"),
};
const MODULES = [
  [/shared\/hooks\/useMediaQuery(\.ts)?$/, shim("media.ts")],
  [/profile\/api\/photo\.queries(\.ts)?$/, shim("session.ts")],
  [/api\/session\.queries(\.ts)?$/, shim("session.ts")],
  [/templates\/api\/useDueCount(\.ts)?$/, shim("session.ts")],
];

const appModules = {
  name: "app-modules",
  setup(build) {
    build.onResolve({ filter: /.*/ }, ({ path: name, importer, kind, pluginData }) => {
      const replaced = PACKAGES[name] ?? MODULES.find(([pattern]) => pattern.test(name))?.[1];
      if (replaced) return { path: replaced };
      if (name.startsWith("@/")) {
        const base = `${SRC}/${name.slice(2)}`;
        const file = ["", ".ts", ".tsx", "/index.ts"]
          .map((end) => base + end)
          .find((candidate) => path.extname(candidate) && existsSync(candidate));
        if (file) return { path: file };
      }
      // Los paquetes que importa esta carpeta están instalados en la app.
      const isPackage = !name.startsWith(".") && !name.startsWith("/");
      if (isPackage && importer.startsWith(HERE) && pluginData !== "again")
        return build.resolve(name, { resolveDir: WEB, kind, pluginData: "again" });
    });
  },
};

const entry = readFileSync(`${HERE}/entry.tsx`, "utf8");
/** Los componentes que se anuncian son los de `entry.tsx`, uno por línea; `Scene` e `Icons` son de apoyo. */
const components = [...entry.matchAll(/^export \{ (\w+).*from "@\//gm)].map(([, name]) => ({
  name,
}));

const result = await esbuild.build({
  entryPoints: [`${HERE}/entry.tsx`],
  bundle: true,
  format: "iife",
  globalName: "__ft",
  minify: true,
  write: false,
  jsx: "automatic",
  target: "es2022",
  legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [appModules],
  tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
  logLevel: "warning",
  charset: "utf8",
});
// El paquete se inserta dentro de una etiqueta <script>.
const js = result.outputFiles[0].text
  .trim()
  .replaceAll("</script", "<\\/script")
  .replaceAll("<!--", "\\x3C!--");
const header = JSON.stringify({ format: 4, namespace: "FinanceTracker", components });

// Los colores, la letra y el radio de las cards salen de los tokens del artifact.
const original = readFileSync(`${SRC}/styles/globals.css`, "utf8");
const styles = original
  .replace(/@font-face \{[\s\S]*?\n\}\n/, "")
  .replace(/^ {2}--[\w-]+: light-dark\(.*\);\n/gm, "")
  .replace("--radius-card: 22px", "--radius-card: var(--radius-card)");
if (styles === original || styles.includes("light-dark(") || styles.includes("@font-face"))
  throw new Error("globals.css cambió de forma: ajusta lo que se le quita aquí.");
const compiler = await compile(styles, { base: `${SRC}/styles`, onDependency() {} });
const sources = [{ base: SRC, pattern: "**/*.{ts,tsx}", negated: false }];
const css = optimize(compiler.build(new Scanner({ sources }).scan()), { minify: true }).code;
// La página fija su `color-scheme` en <html>: repetido en <body>, los controles del navegador siguen el tema.
const scheme =
  "[data-theme=light] body{color-scheme:light}[data-theme=dark] body{color-scheme:dark}";

mkdirSync(OUT, { recursive: true });
writeFileSync(
  `${OUT}/bundle.js`,
  `/* @ds-bundle: ${header} */\n(function(){${js}\nwindow.FinanceTracker=__ft;})();\n`,
);
writeFileSync(`${OUT}/bundle.css`, `${css.trimEnd()}\n${scheme}\n`);
console.log(`${components.length} componentes en ${path.relative(process.cwd(), OUT)}`);
