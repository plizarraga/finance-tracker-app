import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { createUser, signIn, USER } from "./test/auth.ts";

const WRONG = { password: "otra-clave-cualquiera" };
/** La IP desde la que entra la dueña. */
const HOME = "203.0.113.9";

beforeEach(createUser);

/** Hace como si hubiera pasado más de un minuto desde los intentos ya contados. */
const passWindow = () =>
  env.DB.prepare("UPDATE rate_limit SET last_request = last_request - 61000").run();

/** Hace los intentos uno tras otro y devuelve lo que respondió cada uno. */
const statusesOf = async (attempts: number, attempt: (n: number) => Promise<Response>) => {
  const statuses: number[] = [];
  for (let n = 1; n <= attempts; n++) statuses.push((await attempt(n)).status);
  return statuses;
};
const times = (count: number, status: number) => Array.from({ length: count }, () => status);

/** Prueba otro correo en cada intento, siempre desde la misma IP. */
const withAnotherEmail = (n: number) => signIn({ email: `nadie${n}@example.com` });
/** Falla contra la cuenta desde otra IP en cada intento. */
const fromAnotherIp = (n: number) => signIn(WRONG, { ip: `198.51.100.${n}` });

/** Lo que dice un bloqueo, y si pide esperar en `retry-after`. */
const blockOf = async (res: Response) => {
  const { error } = (await res.json()) as { error: { code: string; message: string } };
  return { ...error, waits: Number(res.headers.get("retry-after")) > 0 };
};

/** Deja la cuenta con esos intentos fallidos. */
const failFromManyIps = async (attempts: number) => {
  const statuses = await statusesOf(attempts, fromAnotherIp);
  if (statuses.some((status) => status !== 401)) {
    throw new Error(`No se prepararon los intentos fallidos: ${statuses.join()}`);
  }
};

test("una IP que insiste contra la cuenta no deja fuera a la dueña", async () => {
  const insist = () => signIn(WRONG, { ip: "198.51.100.1" });

  const windows: { insisting: number[]; owner: number }[] = [];
  const expected = { insisting: [...times(5, 401), ...times(35, 429)], owner: 204 };

  for (let window = 1; window <= 3; window++) {
    const insisting = await statusesOf(40, insist);
    const owner = await signIn({}, { ip: HOME });
    windows.push({ insisting, owner: owner.status });
    await passWindow();
  }

  expect(windows).toEqual([expected, expected, expected]);
});

describe("una IP que prueba otro correo en cada intento", () => {
  test("queda bloqueada al sexto, aun con los datos correctos", async () => {
    const statuses = await statusesOf(5, withAnotherEmail);

    const res = await signIn({ email: USER.email, password: USER.password });

    expect(statuses).toEqual(times(5, 401));
    expect(res.status).toBe(429);
    expect(await blockOf(res)).toMatchObject({ code: "too_many_attempts", waits: true });
  });

  test("bloqueada, no escribe más filas", async () => {
    const countRows = () =>
      env.DB.prepare("SELECT COUNT(*) AS n FROM rate_limit").first<number>("n");
    await statusesOf(5, withAnotherEmail);
    const before = await countRows();

    const statuses = await statusesOf(20, (n) => withAnotherEmail(5 + n));

    expect(statuses).toEqual(times(20, 429));
    expect(await countRows()).toBe(before);
  });
});

describe("30 intentos fallidos contra una cuenta desde varias IP", () => {
  const signInAsOwner = () => signIn({ email: "PRUEBA@example.com" }, { ip: HOME });
  beforeEach(() => failFromManyIps(30));

  test("la bloquean aun con la contraseña correcta", async () => {
    const res = await signInAsOwner();

    expect(res.status).toBe(429);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await blockOf(res)).toEqual({
      code: "too_many_attempts",
      message: "Demasiados intentos. Espera un minuto y vuelve a intentar.",
      waits: true,
    });
  });

  test("pasado el minuto, deja entrar", async () => {
    const blocked = await signInAsOwner();
    await passWindow();

    const res = await signInAsOwner();

    expect([blocked.status, res.status]).toEqual([429, 204]);
  });
});

test("entrar bien pone la cuenta en cero", async () => {
  await failFromManyIps(29);

  const owner = await signIn({}, { ip: HOME });
  const statuses = await statusesOf(2, fromAnotherIp);

  expect(owner.status).toBe(204);
  expect(statuses).toEqual([401, 401]);
});
