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

test("crea el usuario con el correo normalizado y el nombre tal cual", async () => {
  await runSql(await buildCreateUserSql(valid));
  expect(await users()).toEqual([{ name: valid.name, email: "prueba@example.com" }]);
});

test("no hace nada si ya hay un usuario, aunque el correo sea otro", async () => {
  await runSql(await buildCreateUserSql(valid));
  await runSql(await buildCreateUserSql({ ...valid, email: "otra@example.com" }));
  expect(await users()).toHaveLength(1);
  const accounts = await env.DB.prepare("SELECT COUNT(*) AS n FROM account").first("n");
  expect(accounts).toBe(1);
});

test("el SQL nunca lleva la contraseña en claro", async () => {
  expect(await buildCreateUserSql(valid)).not.toContain(valid.password);
});

test.each([
  ["contraseña de 11 caracteres", { password: "12345678901" }, "12 caracteres"],
  ["correo inválido", { email: "no-es-correo" }, "correo"],
  ["nombre vacío", { name: "  " }, "nombre"],
])("rechaza %s", async (_, change, message) => {
  await expect(buildCreateUserSql({ ...valid, ...change })).rejects.toThrow(message);
});
