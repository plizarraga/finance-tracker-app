import { readFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
// `public/theme.js` corre antes que el bundle y sin compilar: se prueba tal cual se sirve.
const source = readFileSync("public/theme.js", "utf8");

/** Abre la página como el navegador: el `<head>` de `index.html` y después `theme.js`. */
export function loadTheme() {
  const { head } = new DOMParser().parseFromString(html, "text/html");
  unloadTheme();
  document.head.prepend(...head.querySelectorAll("meta"));
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval
  new Function(source)();
}

/** Quita lo que puso la página, no lo guardado. */
export function unloadTheme() {
  delete document.documentElement.dataset.theme;
  delete window.appTheme;
  for (const meta of document.head.querySelectorAll("meta")) meta.remove();
}
