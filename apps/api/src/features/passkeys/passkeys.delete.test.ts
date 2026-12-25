import { uniqueId } from "contract/test";
import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { passkeysOf } from "./test/passkeys.ts";

let my: ReturnType<typeof passkeysOf>;
beforeEach(async () => {
  my = passkeysOf(await signedInClient("ana"));
});

const LAST = {
  error: {
    code: "last_passkey",
    message: "Es la única que tienes. Crea otra para poder eliminarla.",
  },
};

test("se elimina la que se pide, y repetirlo no es error", async () => {
  const { passkey: first } = await my.add();
  const { passkey: second } = await my.add();
  await my.add();

  const res = await my.remove(first.id);
  const again = await my.remove(first.id);

  expect([res.status, again.status]).toEqual([204, 204]);
  const left = (await my.list()).map(({ id }) => id);
  expect(left).toHaveLength(2);
  expect(left).toContain(second.id);
});

test("la última no se puede eliminar", async () => {
  const { passkey } = await my.add();

  const res = await my.remove(passkey.id);

  expect(res.status).toBe(422);
  expect(await res.json()).toEqual(LAST);
  expect(await my.list()).toEqual([passkey]);
});

test("al eliminar las dos a la vez, una se queda", async () => {
  const { passkey: first } = await my.add();
  const { passkey: second } = await my.add();

  const statuses = (await Promise.all([my.remove(first.id), my.remove(second.id)])).map(
    ({ status }) => status,
  );

  expect(statuses.toSorted((a, b) => a - b)).toEqual([204, 422]);
  expect(await my.list()).toHaveLength(1);
});

test("las de otra persona no se ven, no se eliminan y no cuentan", async () => {
  const beto = passkeysOf(await signedInClient("beto"));
  const { passkey: hers } = await beto.add();
  await beto.add();
  const { passkey } = await my.add();

  const removingHers = await my.remove(hers.id);
  const removingMine = await my.remove(passkey.id);

  // Como una que no existe: no dice que es de alguien más.
  expect(removingHers.status).toBe(204);
  expect(removingMine.status).toBe(422);
  expect(await my.list()).toEqual([passkey]);
  expect(await beto.list()).toHaveLength(2);
});

test("sin ninguna, eliminar una que no existe no es error", async () => {
  expect((await my.remove(uniqueId())).status).toBe(204);
  expect(await my.list()).toEqual([]);
});
