import { expect, test } from "vite-plus/test";
import type { TemplateEntry } from "./config.ts";
import { buildTemplateEntry } from "./import-config.factory.ts";
import { planOf } from "./plan-of.ts";
import { reviewTemplateDates } from "./template-dates.ts";
import { baseConfig, baseRows, source } from "./test-source.ts";

/** Lo que se avisa de una plantilla. En la exportación de siempre, la última renta es del 3 de enero de 2026. */
function warningsOf(change: Partial<TemplateEntry>) {
  const { data } = planOf(source(baseRows(), baseConfig(), [buildTemplateEntry(change)]));
  return reviewTemplateDates(data);
}

test("avisa qué fecha se salta una plantilla", () => {
  const warnings = warningsOf({ name: "Renta", nextDate: "2026-03-03" });

  expect(warnings).toEqual([
    "Plantilla «Renta»: su próxima fecha es el 3 de marzo de 2026, pero no aparece registrada la del 3 de febrero de 2026; el último movimiento con su nombre es del 3 de enero de 2026.",
  ]);
});

test.each<[string, Partial<TemplateEntry>]>([
  ["la fecha anterior se registró ese día", { nextDate: "2026-02-03" }],
  ["se registró después de su fecha", { nextDate: "2026-02-01" }],
  ["se registró 7 días antes", { nextDate: "2026-02-10" }],
  ["toca cada año y ya se registró el anterior", { repeatMonths: 12, nextDate: "2027-01-03" }],
  ["no tiene fecha", { repeatMonths: null, nextDate: null }],
])("no avisa si %s", (_, change) => {
  const warnings = warningsOf(change);

  expect(warnings).toEqual([]);
});

test("avisa si se registró 8 días antes", () => {
  const warnings = warningsOf({ nextDate: "2026-02-11" });

  expect(warnings).toEqual([expect.stringContaining("11 de enero de 2026")]);
});

test("en un mes sin el día elegido, la fecha saltada es su último día", () => {
  const warnings = warningsOf({ nextDate: "2026-03-31" });

  expect(warnings).toEqual([expect.stringContaining("28 de febrero de 2026")]);
});

test("pide revisar a mano la que no tiene un movimiento con su nombre", () => {
  const warnings = warningsOf({ name: "Hipoteca" });

  expect(warnings).toEqual([expect.stringMatching(/a mano.*«Hipoteca»/)]);
});
