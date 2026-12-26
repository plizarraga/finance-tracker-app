import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { buildNewAccount, buildNewAdjustment, buildNewTransfer } from "contract/test";
import { createAccounts } from "../../src/features/accounts/test/accounts.ts";
import { createMovements } from "../../src/features/movements/test/movements.ts";
import { signedInClient } from "../../src/test/client.ts";
import { buildExtraEntry, buildTemplateEntry } from "./import-config.factory.ts";
import { differences, measure } from "./measure.ts";
import { renderReport, reviewPlan } from "./report.ts";
import { planOf } from "./plan-of.ts";
import { baseConfig, baseRows, source } from "./test-source.ts";
import { importData } from "./write.ts";

async function simulate(config = baseConfig(), rows = baseRows()) {
  const plan = planOf(source(rows, config));
  const ana = await signedInClient("ana");
  await importData(env.DB, ana.userId, plan.data);
  return { ana, plan, measured: await measure(env.DB, ana.userId, plan.years) };
}

/** Lo que dice la revisión, con los errores y los avisos cada uno en un solo texto. */
function reviewText(...args: Parameters<typeof reviewPlan>) {
  const { errors, warnings } = reviewPlan(...args);
  return { errors: errors.join("\n"), warnings: warnings.join("\n") };
}

test("cuadra cuando los CSV, lo esperado y la base dicen lo mismo", async () => {
  const { plan, measured } = await simulate();

  const review = reviewPlan(plan, measured);

  expect(review).toEqual({ errors: [], warnings: [] });
});

test("el reporte de lo que cuadra trae los totales de cada tipo y de cada categoría", async () => {
  const { plan, measured } = await simulate();

  const report = renderReport(plan, measured);

  expect(report).toContain("**Cuadra.**");
  expect(report).toMatch(
    /\| 2026 \| Gastos \| 3 \| \$92\.00 \| 3 \| \$92\.00 \| 2 \| \$90\.00 \| 1 \| \$2\.00 \|/,
  );
  expect(report).toMatch(/\| \*\*Comer fuera\*\* \|.*\| 1 · \$0\.50 \| 1 · \$10\.00 \|/);
});

test("los extras no cuentan contra los CSV", async () => {
  const config = baseConfig();
  config.extra = [
    buildExtraEntry({ type: "income", date: "2024-05-01", cents: 900, category: "Sueldo" }),
    buildExtraEntry({ type: "adjustment", date: "2025-05-01", cents: -5 }),
  ];
  const { plan, measured } = await simulate(config);

  const { errors } = reviewPlan(plan, measured);

  expect(errors).toEqual([]);
});

test("un saldo distinto solo avisa", async () => {
  const config = baseConfig();
  config.expected.balances["Nómina"] = 137_001;
  const { plan, measured } = await simulate(config);

  const review = reviewText(plan, measured);

  expect(review).toEqual({ errors: "", warnings: expect.stringMatching(/Nómina.*-\$0\.01/) });
});

test("una plantilla que se salta una fecha solo avisa", async () => {
  const { measured } = await simulate();
  const rent = buildTemplateEntry({ name: "Renta", nextDate: "2026-03-03" });
  const plan = planOf(source(baseRows(), baseConfig(), [rent]));

  const review = reviewText(plan, measured);

  expect(review).toEqual({ errors: "", warnings: expect.stringContaining("«Renta»") });
});

test("un total distinto impide importar", async () => {
  const config = baseConfig();
  Object.assign(config.expected.totals["2026"] ?? {}, { income: { count: 2, cents: 60_301 } });
  const { plan, measured } = await simulate(config);

  const review = reviewText(plan, measured);

  expect(review.errors).toMatch(/2026, ingresos/);
  expect(renderReport(plan, measured)).toContain("**No cuadra.**");
});

test("un año sin totales esperados, o esperado y sin carpeta, no cuadra", async () => {
  const config = baseConfig();
  delete config.expected.totals["2025"];
  Object.assign(config.expected.totals, { "2023": config.expected.totals["2026"] });
  const { plan, measured } = await simulate(config);

  const { errors } = reviewText(plan, measured);

  expect(errors).toMatch(/2025/);
  expect(errors).toMatch(/2023/);
});

/** Deja la base distinta de lo importado: falta un ajuste y a los ingresos les sobra un centavo. */
async function damaged() {
  const { ana, plan, measured } = await simulate();
  await env.DB.prepare("DELETE FROM movements WHERE name = 'Cuadrar' AND cents < 0").run();
  await env.DB.prepare("UPDATE movements SET cents = cents + 1 WHERE name = 'Quincena'").run();
  return { plan, measured, after: await measure(env.DB, ana.userId, plan.years) };
}

test("la revisión nota si a la base le falta o le sobra algo", async () => {
  const { plan, after } = await damaged();

  const { errors } = reviewText(plan, after);

  expect(errors).toMatch(/2026, ajustes/);
  expect(errors).toMatch(/2025, ingresos/);
});

test("al comparar con la simulación, dice en qué total y en qué cuenta cambió la base", async () => {
  const { plan, measured, after } = await damaged();

  const found = differences(plan.data, measured, after).join("\n");

  expect(found).toMatch(/2026.*ajustes/);
  expect(found).toMatch(/Plástico/);
});

/** Lo importado, y cómo se mide después de registrar en la app una cuenta y dos movimientos. */
async function withAppRecords() {
  const { ana, plan, measured } = await simulate();
  const nomina = plan.data.accounts[0]?.id ?? "";
  const { create } = createMovements(ana);
  const { body: own } = await createAccounts(ana).create(buildNewAccount({ openingCents: 7 }));
  await create(buildNewTransfer({ accountId: nomina, toAccountId: own.id }));
  await create(buildNewAdjustment({ accountId: nomina, cents: -30 }));
  return { plan, measured, after: await measure(env.DB, ana.userId, plan.years) };
}

test("al comparar con la simulación, lo registrado en la app no estorba", async () => {
  const { plan, measured, after } = await withAppRecords();

  const found = differences(plan.data, measured, after);

  expect(after.appMovements).toBe(2);
  expect(found).toEqual([]);
});

test("al comparar con la simulación, una cuenta o categoría de otra importación sí estorba", async () => {
  const { plan, measured, after } = await withAppRecords();
  const { accounts, categories } = plan.data;
  const smaller = { ...plan.data, accounts: accounts.slice(1), categories: categories.slice(1) };

  const found = differences(smaller, measured, after);

  expect(after.appMovements).toBe(2);
  expect(found).toEqual([
    expect.stringContaining("Nómina"),
    expect.stringContaining("Comer fuera"),
  ]);
});
