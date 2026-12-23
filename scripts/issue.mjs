// Lee un issue entero con `gh`: cuerpo, comentarios, etiquetas, sub-issues y bloqueos con su estado.
// `gh issue view` no muestra juntos los bloqueos, los sub-issues y los comentarios (docs/agents/issue-tracker.md).
// Uso: pnpm issue <número> [--sin-comentarios] [--seccion "<título ##>"]...
// Los recortes son para leer el spec padre de un ticket sin traer sus 20k caracteres: el ticket propio se lee entero.
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const USAGE = 'uso: pnpm issue <número> [--sin-comentarios] [--seccion "<título ##>"]...';

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      "sin-comentarios": { type: "boolean" },
      seccion: { type: "string", multiple: true },
    },
  });
} catch {
  args = null;
}
const number = args?.positionals.length === 1 ? args.positionals[0] : undefined;
if (!/^\d+$/.test(number ?? "")) {
  console.error(USAGE);
  process.exit(1);
}
const skipComments = args.values["sin-comentarios"] ?? false;
const requested = (args.values.seccion ?? []).map((title) => title.trim());
const wanted = requested.map((title) => title.toLowerCase());

const base = `repos/{owner}/{repo}/issues/${number}`;
const api = (path) => JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8" }));

/** Una relación que el repo no sirve (o una API que falla) no tumba la lectura: el resto del issue sigue siendo útil. */
const related = (path) => {
  try {
    return api(path).map(({ number: n, state, title }) => `#${n} [${state}] ${title}`);
  } catch {
    return null;
  }
};

const list = (label, items) =>
  `${label}: ${items === null ? "no disponible" : items.length ? `\n  ${items.join("\n  ")}` : "ninguno"}`;

/** Parte el cuerpo en secciones `## `; un `##` dentro de un bloque de código no abre sección. */
const splitSections = (body) => {
  const sections = [];
  let fenced = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = !fenced && /^## (.+)$/.exec(line);
    if (heading || sections.length === 0)
      sections.push({ title: heading ? heading[1].trim() : null, lines: [] });
    sections.at(-1).lines.push(line);
  }
  return sections;
};

/** Con `--seccion`, solo las secciones pedidas y la lista de las demás, para que el lector sepa qué dejó fuera. */
const pickSections = (body) => {
  const sections = splitSections(body).filter((section) => section.title !== null);
  const picked = sections.filter((section) => wanted.includes(section.title.toLowerCase()));
  const missing = requested.filter(
    (title) => !sections.some((section) => section.title.toLowerCase() === title.toLowerCase()),
  );
  if (missing.length) console.error(`sin la sección: ${missing.join(", ")}`);
  const left = sections
    .filter((section) => !picked.includes(section))
    .map((section) => section.title);
  return [
    ...picked.map((section) => section.lines.join("\n").trimEnd()),
    `(otras secciones: ${left.join(", ") || "ninguna"})`,
  ].join("\n\n");
};

const issue = api(base);
const body = issue.body ?? "";

console.log(`#${issue.number} [${issue.state}] ${issue.title}`);
console.log(`Etiquetas: ${issue.labels.map((label) => label.name).join(", ") || "ninguna"}`);
console.log(list("Bloqueado por", related(`${base}/dependencies/blocked_by`)));
console.log(list("Bloquea", related(`${base}/dependencies/blocking`)));
console.log(list("Sub-issues", related(`${base}/sub_issues`)));
console.log(`\n--- Cuerpo ---\n${wanted.length ? pickSections(body) : body}`);
if (skipComments) {
  console.log(`\n--- Comentarios: omitidos (${issue.comments ?? "?"}) ---`);
} else {
  const comments = api(`${base}/comments?per_page=100`);
  console.log(`\n--- Comentarios (${comments.length}) ---`);
  for (const comment of comments)
    console.log(`\n[${comment.created_at}] ${comment.user.login}:\n${comment.body}`);
}
