import { env } from "cloudflare:workers";
import { addDays } from "contract";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { importMovements } from "./test/import-movements.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

const HEADER = "Fecha,Tipo,Nombre,Categoría,Cuenta,Cuenta de destino,Monto,Nota";
const BOM = "\uFEFF";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

/** El texto del archivo. `text()` se comería la marca del principio, que aquí también se comprueba. */
const textOf = async (response: Response) =>
  new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer());

/** Las filas de lo que se exporta con esos filtros, sin el encabezado. */
const exportedRows = async (query = "", ledger = my) => {
  const text = await textOf(await ledger.client.download(`/movements/export${query}`));
  return text.split("\r\n").slice(1, -1);
};

test("se baja como un archivo CSV que nadie guarda en el camino", async () => {
  const response = await my.client.download("/movements/export");

  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="movimientos.csv"',
    "cache-control": "no-store",
  });
});

test("sin movimientos trae solo el encabezado, con la marca que Excel necesita para los acentos", async () => {
  const text = await textOf(await my.client.download("/movements/export"));

  expect(text).toBe(`${BOM}${HEADER}\r\n`);
});

test("un gasto sale con signo menos y un ingreso sin signo", async () => {
  await my.create(
    my.expense({ date: "2026-03-11", name: "Súper", cents: 123_450, note: "Despensa" }),
  );
  await my.create(my.income({ date: "2026-03-10", name: "Quincena", cents: 1_234_567 }));

  const rows = await exportedRows();

  expect(rows).toEqual([
    "2026-03-11,Gasto,Súper,Comida,Débito,,-1234.50,Despensa",
    "2026-03-10,Ingreso,Quincena,Sueldo,Débito,,12345.67,",
  ]);
});

test("una transferencia dice de dónde a dónde y un ajuste conserva su signo", async () => {
  await my.create(my.transfer({ date: "2026-03-11", name: "Retiro", cents: 5 }));
  await my.create(my.adjustment({ date: "2026-03-10", name: "", cents: -300, note: "Conteo" }));

  const rows = await exportedRows();

  expect(rows).toEqual([
    "2026-03-11,Transferencia,Retiro,,Débito,Efectivo,0.05,",
    "2026-03-10,Ajuste,,,Débito,,-3.00,Conteo",
  ]);
});

test.each([
  ["comas", "Pan, leche", '"Pan, leche"'],
  ["comillas", 'Cine "VIP"', '"Cine ""VIP"""'],
  ["punto y coma", "Pan; leche", '"Pan; leche"'],
  ["una fórmula con =", "=1+1", "'=1+1"],
  ["una fórmula con +", "+52 800", "'+52 800"],
  ["una fórmula con -", "-2+3", "'-2+3"],
  ["una fórmula con @", "@SUM(A1)", "'@SUM(A1)"],
  ["una fórmula con comillas", '=HYPERLINK("x")', `"'=HYPERLINK(""x"")"`],
  ["un signo a la mitad, que no es fórmula", "Coca-Cola", "Coca-Cola"],
])("el nombre con %s no rompe el archivo ni se ejecuta", async (_title, name, expected) => {
  await my.create(my.expense({ name }));

  const [row] = await exportedRows();

  expect(row).toBe(`2026-03-10,Gasto,${expected},Comida,Débito,,-10.00,`);
});

test("una nota de varias líneas queda en una sola celda", async () => {
  await my.create(my.expense({ name: "Regalo", note: "Uno\nDos" }));

  const text = await textOf(await my.client.download("/movements/export"));

  expect(text).toBe(
    `${BOM}${HEADER}\r\n2026-03-10,Gasto,Regalo,Comida,Débito,,-10.00,"Uno\nDos"\r\n`,
  );
});

test("exporta lo que coincide con la búsqueda y el periodo, y nada más", async () => {
  await my.create(my.expense({ name: "Tacos", date: "2026-03-31" }));
  await my.create(my.expense({ name: "Tacos", date: "2026-04-01" }));
  await my.create(my.expense({ name: "Cine", date: "2026-03-15" }));

  const rows = await exportedRows("?q=tacos&from=2026-03-01&to=2026-03-31");

  expect(rows).toEqual(["2026-03-31,Gasto,Tacos,Comida,Débito,,-10.00,"]);
});

test("un filtro que no existe se rechaza en vez de exportar todo", async () => {
  const response = await my.client.download("/movements/export?mes=2026-03");

  expect(response.status).toBe(400);
});

test("miles de movimientos salen completos, sin repetir y del más nuevo al más viejo", async () => {
  const dates = Array.from({ length: 2_500 }, (_, index) => addDays("2020-01-01", index));
  const movements = dates.map((date) => ({
    type: "expense" as const,
    date,
    cents: 1_000,
    accountId: my.bank,
    categoryId: my.food,
  }));
  await importMovements(env.DB, my.client.userId, movements);

  const rows = await exportedRows();

  expect(rows.map((row) => row.slice(0, 10))).toEqual(dates.toReversed());
});

test("no lleva nada de otra persona", async () => {
  const beto = await createLedger(await signedInClient("beto"));
  await my.create(my.expense({ name: "Privado" }));

  expect(await exportedRows("", beto)).toEqual([]);
});

test("sin sesión no se exporta", async () => {
  expect(await my.client.statusWith({}, "/movements/export")).toBe(401);
});
