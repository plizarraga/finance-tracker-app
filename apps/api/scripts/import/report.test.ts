import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../src/test/client.ts";
import { differences, measure } from "./measure.ts";
import { buildPlan } from "./plan.ts";
import { renderReport, reviewPlan } from "./report.ts";
import { baseConfig, baseRows, source } from "./test-source.ts";
import { importData } from "./write.ts";

async function simulate(config: object = baseConfig(), rows = baseRows()) {
  const { plan, errors } = buildPlan(source(rows, config));
  if (!plan) throw new Error(errors.join("\n"));
  const ana = await signedInClient("ana");
  await importData(env.DB, ana.userId, plan.data);
  return { ana, plan, measured: await measure(env.DB, ana.userId, plan.years) };
}

test("cuadra cuando los CSV, lo esperado y la base dicen lo mismo", async () => {
  const { plan, measured } = await simulate();
  expect(reviewPlan(plan, measured)).toEqual({ errors: [], warnings: [] });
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
    {
      type: "income",
      date: "2024-05-01",
      cents: 900,
      account: "Nómina",
      category: "Sueldo",
      name: "",
      note: "",
    },
    { type: "adjustment", date: "2025-05-01", cents: -5, account: "Nómina", name: "", note: "" },
  ];
  const { plan, measured } = await simulate(config);
  expect(reviewPlan(plan, measured).errors).toEqual([]);
});

test("un total distinto impide importar; un saldo distinto solo avisa", async () => {
  const config = baseConfig();
  config.expected.balances["Nómina"] = 137_001;
  const other = await simulate(config);
  const { errors, warnings } = reviewPlan(other.plan, other.measured);
  expect(errors).toEqual([]);
  expect(warnings.join()).toMatch(/Nómina.*-\$0\.01/);

  config.expected.totals["2026"] = {
    ...config.expected.totals["2026"],
    income: { count: 2, cents: 60_301 },
  };
  const { plan } = buildPlan(source(baseRows(), config));
  if (!plan) throw new Error("sin plan");
  expect(reviewPlan(plan, other.measured).errors.join()).toMatch(/2026, ingresos/);
  expect(renderReport(plan, other.measured)).toContain("**No cuadra.**");
});

test("un año sin totales esperados, o esperado y sin carpeta, no cuadra", async () => {
  const config = baseConfig();
  delete config.expected.totals["2025"];
  config.expected.totals["2023"] = config.expected.totals["2026"] ?? {};
  const { plan, measured } = await simulate(config);
  const errors = reviewPlan(plan, measured).errors.join("\n");
  expect(errors).toMatch(/2025/);
  expect(errors).toMatch(/2023/);
});

test("nota si a la base le falta o le sobra algo", async () => {
  const { ana, plan, measured } = await simulate();
  await env.DB.prepare("DELETE FROM movements WHERE name = 'Cuadrar' AND cents < 0").run();
  await env.DB.prepare("UPDATE movements SET cents = cents + 1 WHERE name = 'Quincena'").run();
  const after = await measure(env.DB, ana.userId, plan.years);
  const { errors } = reviewPlan(plan, after);
  expect(errors.join("\n")).toMatch(/2026, ajustes/);
  expect(errors.join("\n")).toMatch(/2025, ingresos/);
  const found = differences(plan.data, measured, after).join("\n");
  expect(found).toMatch(/2026.*ajustes/);
  expect(found).toMatch(/Plástico/);
});

test("al comparar con la simulación, lo registrado en la app no estorba y una cuenta de otra importación sí", async () => {
  const { ana, plan, measured } = await simulate();
  const { accounts } = plan.data;
  const own = await ana.call<{ id: string }>("POST", "/accounts", {
    name: "De la app",
    kind: "cash",
    openingCents: 7,
    openingDate: "2026-01-01",
  });
  for (const body of [
    { type: "transfer", toAccountId: own.body.id, cents: 40 },
    { type: "adjustment", cents: -30, note: "Conteo" },
  ]) {
    const reply = await ana.call("POST", "/movements", {
      ...body,
      date: "2026-02-01",
      accountId: accounts[0]?.id,
    });
    expect(reply.status).toBe(201);
  }
  const after = await measure(env.DB, ana.userId, plan.years);
  expect(after.appMovements).toBe(2);
  expect(differences(plan.data, measured, after)).toEqual([]);

  const smaller = {
    ...plan.data,
    accounts: accounts.slice(1),
    categories: plan.data.categories.slice(1),
  };
  expect(differences(smaller, measured, after).join("\n")).toMatch(/Nómina.*\n.*Comer fuera/);
});
