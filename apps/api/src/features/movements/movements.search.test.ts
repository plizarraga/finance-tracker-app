import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

/** Los nombres de lo que encuentra, en orden alfabético: aquí el de la lista no importa. */
const found = async (q: string) => (await my.names({ q })).toSorted();

test.each([
  ["sin importar acentos ni mayúsculas", "panaderia", ["Panadería"]],
  ["en cualquier orden", "muerto PANADERÍA", ["Panadería"]],
  ["en cualquier campo", "débito  comida gasto muerto", ["Panadería"]],
  ["y pueden estar en varios", "pan", ["Pan", "Panadería"]],
  ["y si falta una no lo encuentra", "pan ingreso", []],
  ["y sin palabras salen todos", "  ", ["Pan", "Panadería"]],
])("todas las palabras deben aparecer, %s", async (_, q, expected) => {
  await my.create(my.expense({ name: "Panadería", note: "Pan de MUERTO", accountId: my.bank }));
  await my.create(my.expense({ name: "Pan", accountId: my.cash }));

  const names = await found(q);

  expect(names).toEqual(expected);
});

describe("cada palabra coincide solo al inicio de otra", () => {
  let bank: string;
  let pantry: string;
  beforeEach(async () => {
    bank = await my.account("Banco");
    pantry = await my.category("Despensa");
    const ai = await my.category("IA");
    await my.create(my.expense({ name: "Farmacia", note: "gimnasia" }));
    await my.create(my.expense({ name: "Suscripción", categoryId: ai }));
    await my.create(my.expense({ name: "Leche", categoryId: pantry, accountId: bank }));
  });

  test.each([
    ["no a la mitad ni al final", "ia", ["Suscripción"]],
    ["en las etiquetas", "desp ban", ["Leche"]],
    ["en la primera palabra del nombre", "lech", ["Leche"]],
    ["en la primera de las etiquetas", "gast", ["Farmacia", "Leche", "Suscripción"]],
  ])("%s", async (_, q, expected) => {
    const names = await found(q);

    expect(names).toEqual(expected);
  });

  test.each([
    ["encuentra las palabras de los nombres nuevos", "lech gast viv cas caj aho", ["Leche"]],
    ["no encuentra la categoría de antes", "desp", []],
    ["no encuentra la cuenta de antes", "ban", []],
    ["no encuentra la mitad de la categoría", "veres", []],
    ["no encuentra la mitad de la cuenta", "horro", []],
  ])("al renombrar la cuenta y la categoría, %s", async (_, q, expected) => {
    await my.categories.edit(pantry, { name: "Víveres (casa)" });
    await my.accounts.edit(bank, { name: "Caja/Ahorro" });

    const names = await found(q);

    expect(names).toEqual(expected);
  });
});

test.each([
  ["ida", ["Uber (ida y vuelta)"]],
  ["(ida)", ["Uber (ida y vuelta)"]],
  ["didi", ["Uber (ida y vuelta)"]],
  ["uber/didi", ["Uber (ida y vuelta)"]],
  ["vuelta)", ["Uber (ida y vuelta)"]],
  ["bar", ["Bar, Café"]],
  ["cafe", ["Bar, Café"]],
  ["bar,cafe", ["Bar, Café"]],
  ["icloud", ["Bar, Café"]],
  ["iCloud+", ["Bar, Café"]],
  ["%", ["Bar, Café", "Uber (ida y vuelta)"]],
  ["_", ["Bar, Café", "Uber (ida y vuelta)"]],
  ["\\", ["Bar, Café", "Uber (ida y vuelta)"]],
  ["¿? ...", ["Bar, Café", "Uber (ida y vuelta)"]],
])("la puntuación separa palabras: «%s»", async (q, expected) => {
  const cloud = await my.category("iCloud+");
  await my.create(my.expense({ name: "Uber (ida y vuelta)", note: "Uber/Didi" }));
  await my.create(my.expense({ name: "Bar, Café", categoryId: cloud }));

  const names = await found(q);

  expect(names).toEqual(expected);
});

test("admite una palabra larga", async () => {
  const long = "ñandú".repeat(15);
  await my.create(my.expense({ name: long }));

  const names = await found(long);

  expect(names).toEqual([long]);
});

test("admite muchas palabras", async () => {
  const many = "abcdefghijklmnopqrstuvwxyz0123456789!#$%&/()=?-_.:;<".split("").join(" ");
  await my.create(my.expense());

  const names = await found(many.slice(0, 100));

  expect(names).toEqual([]);
});

test.each([
  ["se encuentra por la cuenta nueva, de origen o de destino", "nomina", ["Compra", "Traspaso"]],
  ["se encuentra por la categoría nueva", "super nomina", ["Compra"]],
  ["ya no se encuentra por la categoría de antes", "comida", []],
  ["la nota conserva lo escrito, que no es una etiqueta", "debito", ["Compra"]],
])("al renombrar una cuenta y una categoría, %s", async (_, q, expected) => {
  await my.create(my.expense({ name: "Compra", note: "débito", accountId: my.bank }));
  await my.create(my.transfer({ name: "Traspaso", accountId: my.cash, toAccountId: my.bank }));
  await my.accounts.edit(my.bank, { name: "Nómina" });
  await my.categories.edit(my.food, { name: "Súper" });

  const names = await found(q);

  expect(names).toEqual(expected);
});

test("un renombre rechazado no cambia las búsquedas", async () => {
  await my.create(my.expense({ name: "Compra", accountId: my.bank }));

  const res = await my.accounts.edit(my.bank, { name: "Efectivo" });

  expect(res).toMatchObject(failsWith(409, "account_name_taken"));
  expect(await found("debito")).toEqual(["Compra"]);
  expect(await found("efectivo")).toEqual([]);
});
