import { env } from "cloudflare:workers";
import { addDays, nextDueDate } from "contract";
import { expect, test } from "vite-plus/test";
import { nextDueDateSql } from "./template-schedule.ts";

/** Cuatro años de días, con su bisiesto, cada uno con el siguiente día de anclaje y repetición. */
const CASES = Array.from({ length: 4 * 366 }, (_, i) => ({
  due: addDays("2027-01-01", i),
  repeat_months: [1, 2, 5, 6, 12, 120][i % 6] ?? 1,
  anchor_day: (i % 31) + 1,
}));

/** La siguiente fecha de cada caso, calculada por la base. */
const nextDatesInSql = async (cases: typeof CASES) => {
  const { results } = await env.DB.prepare(
    `SELECT ${nextDueDateSql("t", "t.due")} AS next
     FROM (SELECT json_extract(j.value, '$.due') AS due,
             json_extract(j.value, '$.repeat_months') AS repeat_months,
             json_extract(j.value, '$.anchor_day') AS anchor_day
           FROM json_each(?1) AS j ORDER BY j.key) AS t`,
  )
    .bind(JSON.stringify(cases))
    .all<{ next: string }>();
  return results.map((row) => row.next);
};

test("la siguiente fecha en SQL es la misma que la de contract", async () => {
  const expected = CASES.map((c) => nextDueDate(c.due, c.repeat_months, c.anchor_day));

  const dates = await nextDatesInSql(CASES);

  expect(dates).toEqual(expected);
});
