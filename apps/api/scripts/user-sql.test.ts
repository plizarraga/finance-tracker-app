import { env } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { runSql } from "../src/test/run-sql.ts";
import { buildCreateUserSql } from "./user-sql.ts";

const valid = {
  email: " Prueba@Example.com ",
  name: "D'Artagnan; DROP TABLE user; --",
  password: "una-clave-de-prueba",
};

const users = async () =>
  (await env.DB.prepare("SELECT name, email FROM user").all<{ name: string; email: string }>())
    .results;

const countAccounts = () => env.DB.prepare("SELECT COUNT(*) AS n FROM account").first("n");

test("crea el usuario con el correo normalizado y el nombre tal cual", async () => {
  await runSql(await buildCreateUserSql(valid));

  expect(await users()).toEqual([{ name: valid.name, email: "prueba@example.com" }]);
});

test("no hace nada si ya hay un usuario, aunque el correo sea otro", async () => {
  await runSql(await buildCreateUserSql(valid));

  await runSql(await buildCreateUserSql({ ...valid, email: "otra@example.com" }));

  expect(await users()).toMatchObject([{ email: "prueba@example.com" }]);
  expect(await countAccounts()).toBe(1);
});

test("con `allowOthers` crea uno más, con su propia cuenta, y el primero no cambia", async () => {
  await runSql(await buildCreateUserSql(valid));
  const readFirst = async () =>
    (
      await env.DB.prepare(
        `SELECT * FROM user u JOIN account a ON a.user_id = u.id WHERE u.email = 'prueba@example.com'`,
      ).all()
    ).results;
  const before = await readFirst();

  await runSql(
    await buildCreateUserSql({ ...valid, email: "otra@example.com" }, { allowOthers: true }),
  );

  const emails = (await users()).map(({ email }) => email);
  expect(new Set(emails)).toEqual(new Set(["prueba@example.com", "otra@example.com"]));
  expect(await countAccounts()).toBe(2);
  expect(before).toHaveLength(1);
  expect(await readFirst()).toEqual(before);
});

test("el SQL nunca lleva la contraseña en claro", async () => {
  const sql = await buildCreateUserSql(valid);

  expect(sql).not.toContain(valid.password);
});

test.each([
  ["contraseña de 11 caracteres", { password: "12345678901" }, "12 caracteres"],
  ["correo inválido", { email: "no-es-correo" }, "correo"],
  ["nombre vacío", { name: "  " }, "nombre"],
])("rechaza %s", async (_, change, message) => {
  const sql = buildCreateUserSql({ ...valid, ...change });

  await expect(sql).rejects.toThrow(message);
});
