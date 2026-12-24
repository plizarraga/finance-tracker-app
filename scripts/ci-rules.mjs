// Las decisiones de `ci-wait.mjs`, sin procesos ni red. Una corrida llega como la da GitHub, con sus `jobs` (cada uno con
// sus `annotations`) y sus `artifacts`.

/** El job que resume a los demás; `deploy:production` pide el mismo. */
const CHECK = "check";
/** GitHub guarda hasta 10 errores por paso: con 10 a la vista, puede haber más. */
const MAX_DETAILS = 10;

/** Hasta 6 dígitos es un PR; todo lo demás, un commit (también un SHA corto de puros dígitos, que tiene 7 o más). */
export const parseTarget = (argument) =>
  /^[1-9]\d{0,5}$/.test(argument) ? { pr: Number(argument) } : { ref: argument };

export const parseMinutes = (value = "30") => {
  const minutes = /^\d+(\.\d+)?$/.test(value) ? Number(value) : 0;
  return minutes > 0 ? minutes : undefined;
};

/** Lo que no se arregla repitiendo la consulta: sin sesión, no existe o no es válido. */
export const isPermanentError = (message) => /\(HTTP (401|404|422)\)/.test(message);

const isDone = (job) => job.status === "completed";
const isBad = (job) => isDone(job) && job.conclusion !== "success";
const checkOf = (run) => run.jobs.find((job) => job.name === CHECK);
const othersOf = (run) => run.jobs.filter((job) => job.name !== CHECK);

const resultOfRun = (run) => {
  const check = checkOf(run);
  if (check && isDone(check)) return check.conclusion === "success" ? "green" : "red";
  if (run.status === "completed" && run.conclusion !== "success") return "red";
  // Con una falla `check` ya no puede pasar, así que no se le espera; a los demás sí, para dar todas las fallas juntas.
  const others = othersOf(run);
  return others.every(isDone) && others.some(isBad) ? "red" : "pending";
};

/** Como `checkProblem` en `deploy-rules.ts`: si el commit tiene varias corridas, `check` debe pasar en todas. */
export const resultOf = (runs) => {
  const results = runs.map(resultOfRun);
  return ["pending", "red"].find((result) => results.includes(result)) ?? "green";
};

/** Los que explican el rojo: `check` solo cuenta si es el único que no pasó. */
const badJobsOf = (run) => {
  const others = othersOf(run).filter(isBad);
  return others.length ? others : run.jobs.filter(isBad);
};

export const failedJobsOf = (runs) =>
  runs.filter((run) => resultOfRun(run) === "red").flatMap(badJobsOf);

const duration = ({ started_at: start, completed_at: end }) => {
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  const rest = seconds % 60;
  return seconds < 60
    ? `${rest}s`
    : `${Math.floor(seconds / 60)}m ${String(rest).padStart(2, "0")}s`;
};

/** El límite que venció. Si era el del job, GitHub lo da por cancelado; si era el de un paso, por fallido. */
const timeLimitOf = (job) => {
  for (const { message } of job.annotations ?? []) {
    const ofJob = /exceeded the maximum execution time of (\w+)/.exec(message);
    if (ofJob) return ofJob[1];
    const ofStep = /has timed out after (\d+) minute/.exec(message);
    if (ofStep) return `${ofStep[1]} min`;
  }
  return undefined;
};

const wasOnlyCancelled = (job) => job.conclusion === "cancelled" && !timeLimitOf(job);

export const wasSuperseded = (runs) =>
  failedJobsOf(runs).some((job) =>
    job.annotations?.some(({ message }) => message.includes("higher priority waiting request")),
  );

const whatHappened = (job) => {
  const step = job.steps?.find(({ conclusion }) => /failure|cancelled|timed_out/.test(conclusion));
  const where = step ? ` en «${step.name}»` : "";
  const limit = timeLimitOf(job);
  if (limit) return `se cortó por tiempo${where} (límite: ${limit})`;
  if (job.conclusion === "cancelled") return `se canceló${where}`;
  if (job.conclusion === "failure") return `falló${where} (${duration(job)})`;
  return `terminó en «${job.conclusion}»`;
};

/**
 * Las pruebas o los errores que Playwright, Vitest y otros dejan como anotación, ligados a un archivo. Dicen lo mismo que
 * el resumen del log sin tener que bajarlo; las del propio runner apuntan a `.github`.
 */
const detailsOf = (job) => {
  const details = (job.annotations ?? [])
    .filter(({ annotation_level: level, path }) => level === "failure" && path !== ".github")
    .map(
      ({ title, path, start_line: line, message }) =>
        title || `${path}:${line} ${message.split("\n")[0]}`,
    );
  const unique = [...new Set(details)];
  const shown = unique.slice(0, MAX_DETAILS);
  if (unique.length >= MAX_DETAILS) shown.push("(puede haber más: están en el log)");
  return shown;
};

/** `--log-failed` sale vacío si GitHub dio el job por cancelado, como al vencer su límite. */
const logOf = (job) =>
  `Log: gh run view --job ${job.id} ${job.conclusion === "failure" ? "--log-failed" : "--log"}`;

const describeJob = (job) => [
  `  ${job.name}: ${whatHappened(job)}`,
  ...detailsOf(job).map((detail) => `    ${detail}`),
  ...(wasOnlyCancelled(job) ? [] : [`    ${logOf(job)}`]),
];

const describeRun = (run, superseded) => {
  const lines = badJobsOf(run).flatMap(describeJob);
  if (!lines.length)
    lines.push(`  La corrida terminó en «${run.conclusion}» sin llegar a \`check\`.`);
  for (const { name } of run.artifacts ?? [])
    lines.push(`  Artefacto: gh run download ${run.id} -n ${name}`);
  // Repetir la corrida vieja cancelaría la nueva: comparten grupo de concurrencia.
  if (superseded) return lines;
  const when = run.status === "completed" ? "" : " (cuando termine `check`)";
  return [...lines, `Repetir solo lo fallado: gh run rerun ${run.id} --failed${when}`];
};

export const describeGreen = (runs) => {
  const jobs = runs.flatMap((run) => run.jobs);
  const width = Math.max(...jobs.map((job) => job.name.length));
  return ["Verde", ...jobs.map((job) => `  ${job.name.padEnd(width)}  ${duration(job)}`)].join(
    "\n",
  );
};

export const describeRed = (runs, { superseded = false, pr } = {}) => {
  const red = runs.filter((run) => resultOfRun(run) === "red");
  const failed = failedJobsOf(red).some((job) => job.name !== CHECK && !wasOnlyCancelled(job));
  return [
    superseded && !failed ? "Cancelada: llegó un push nuevo; no es una falla de pruebas." : "Rojo",
    ...red.flatMap((run) => describeRun(run, superseded)),
    ...(superseded ? [`Hay un push más nuevo; espera su CI: pnpm ci:wait ${pr ?? "<PR>"}`] : []),
  ].join("\n");
};

export const describeTimeout = (runs, minutes) => {
  const pending = runs
    .flatMap((run) => run.jobs)
    .filter((job) => !isDone(job))
    .map((job) => `${job.name} (${job.status === "in_progress" ? "corriendo" : "en cola"})`);
  const bad = runs.flatMap((run) => run.jobs.filter(isBad)).map((job) => job.name);
  return (
    `Se agotaron los ${minutes} min. Falta: ${pending.join(", ") || CHECK}.` +
    (bad.length ? ` Ya no pasó: ${bad.join(", ")}.` : "")
  );
};
