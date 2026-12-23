import { expect, test } from "vite-plus/test";
import { resultOf } from "./plan-of.ts";
import { csv, expenseRow as row, source, url, withExpenses, withFile } from "./test-source.ts";

test("junta todos los errores de los archivos, con archivo, fila y motivo", () => {
  const input = withExpenses(
    row("a", "12.00"),
    row("b", "$1.00", { date: "2026-01-05" }),
    row("c", "$1.00", { created: "ayer" }),
    row("d", "$1.00", { account: "" }),
    row("e", "$1.00", { category: `${url("Casa")}, ${url("Fonda")}` }),
    row("x".repeat(121), "$1.00"),
    row("g", "$1.00", { date: "December 31, 2025" }),
    ["h", "Casa"],
  );

  const { plan, errors } = resultOf(input);

  expect(plan).toBeUndefined();
  expect(errors.split("\n")).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/2026\/expenses2026\.csv, fila 2:.*«12.00»/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 3:.*«2026-01-05»/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 4:.*«ayer»/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 5:.*Account.*vací/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 6:.*Category.*más de una/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 7:.*name/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 8:.*2026/),
      expect.stringMatching(/2026\/expenses2026\.csv, fila 9:.*columnas/),
    ]),
  );
});

test("los nombres sin asignar se listan con su conteo", () => {
  const input = withExpenses(
    row("a", "$1.00", { category: "Nueva" }),
    row("b", "$1.00", { category: "Nueva", account: "Otra" }),
  );

  const { plan, errors } = resultOf(input);

  expect(plan).toBeUndefined();
  expect(errors).toContain("«Nueva» (2)");
  expect(errors).toContain("«Otra» (1)");
});

test("un medio centavo sin pareja no se puede cuadrar", () => {
  const alone = withExpenses(row("a", "$10.005"), row("b", "$10.005", { account: "Cartera" }));

  const result = resultOf(alone);

  expect(result).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/2026\/expenses2026\.csv, fila 2: .*medio centavo/),
  });
});

test("detiene por un archivo que falta", () => {
  const input = withFile("2025", "income", () => undefined);

  const result = resultOf(input);

  expect(result).toEqual({
    plan: undefined,
    errors: expect.stringContaining("2025/incomes2025.csv: falta el archivo"),
  });
});

test("detiene por una columna que falta", () => {
  const input = withFile("2026", "expense", () =>
    csv("Name,Category,Amount,Date,Created time", []),
  );

  const result = resultOf(input);

  expect(result).toEqual({
    plan: undefined,
    errors: expect.stringMatching(/2026\/expenses2026\.csv: falta la columna «Account»/),
  });
});

test("dice en una sola vez lo que falta en varios archivos", () => {
  const input = withFile("2025", "income", () => undefined);
  Object.assign(input.years.find((y) => y.year === "2026")?.files ?? {}, { transfer: undefined });

  const { errors } = resultOf(input);

  expect(errors).toContain("2025/incomes2025.csv: falta el archivo");
  expect(errors).toContain("2026/transfers2026.csv: falta el archivo");
});

test("detiene si no hay ningún año", () => {
  const result = resultOf({ ...source(), years: [] });

  expect(result).toEqual({ plan: undefined, errors: expect.stringMatching(/año/) });
});

/** Pega las dos primeras filas con unas comillas a la mitad y corta la que sigue. */
function damageRows(text: string) {
  const [header, first = "", second = "", ...rest] = text.trimEnd().split("\n");
  const glued = `${first}ro"to${second}`;
  return [header, glued, second.slice(0, 12), first, second, ...rest].join("\n");
}

test("dos filas pegadas en el archivo no pasan como una, y se dicen todos los daños", () => {
  const input = withFile("2026", "income", damageRows);

  const { plan, errors } = resultOf(input);

  expect(plan).toBeUndefined();
  expect(errors).toMatch(/2026\/incomes2026\.csv, fila 2: .*columnas/);
  expect(errors.split("\n")).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/2026\/incomes2026\.csv, fila 2: .*comilla/),
      expect.stringMatching(/2026\/incomes2026\.csv, fila 3: .*columnas/),
    ]),
  );
});
