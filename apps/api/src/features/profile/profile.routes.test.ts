import { beforeEach, expect, test } from "vite-plus/test";
import { type TestClient, signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { buildJpeg } from "./test/jpeg.factory.ts";
import { photoOf } from "./test/photo.ts";

const LIMIT = 65_536;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(500).fill(1)]);

let client: TestClient;
let photo: ReturnType<typeof photoOf>;
beforeEach(async () => {
  client = await signedInClient("ana");
  photo = photoOf(client);
});

test("sin foto responde vacío, no un error", async () => {
  const res = await photo.read();

  expect(res.status).toBe(204);
});

test("la foto guardada se lee tal cual, como JPEG y sin que nadie la guarde en el camino", async () => {
  const jpeg = buildJpeg();

  const saved = await photo.save(jpeg);
  const res = await photo.read();

  expect(saved).toEqual({ status: 204, body: null });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("image/jpeg");
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpeg);
});

test("subir otra reemplaza la anterior", async () => {
  const second = buildJpeg({ bytes: 3_000 });
  await photo.save(buildJpeg());

  await photo.save(second);

  expect(await photo.bytes()).toEqual(second);
});

test("repetir la misma petición deja la misma foto", async () => {
  const jpeg = buildJpeg();
  await photo.save(jpeg);

  const again = await photo.save(jpeg);

  expect(again.status).toBe(204);
  expect(await photo.bytes()).toEqual(jpeg);
});

test("al quitarla ya no hay foto, y quitarla otra vez no falla", async () => {
  await photo.save(buildJpeg());

  const removed = await photo.remove();
  const again = await photo.remove();

  expect([removed.status, again.status]).toEqual([204, 204]);
  expect(await photo.bytes()).toBeUndefined();
});

test("acepta una que pesa justo el límite", async () => {
  const jpeg = buildJpeg({ bytes: LIMIT });

  const saved = await photo.save(jpeg);

  expect(saved.status).toBe(204);
  expect(await photo.bytes()).toEqual(jpeg);
});

const cut = (jpeg: Uint8Array, end: number) => jpeg.slice(0, end);
test.each([
  ["un PNG que dice ser JPEG", PNG, "image/jpeg", 422, "invalid_photo"],
  ["un JPEG que dice ser PNG", buildJpeg(), "image/png", 422, "invalid_photo"],
  ["nada", new Uint8Array(), "image/jpeg", 422, "invalid_photo"],
  ["solo el principio de un JPEG", cut(buildJpeg(), 3), "image/jpeg", 422, "invalid_photo"],
  ["un JPEG cortado", cut(buildJpeg(), 1_500), "image/jpeg", 422, "invalid_photo"],
  ["uno más ancho", buildJpeg({ width: 257 }), "image/jpeg", 422, "invalid_photo"],
  ["uno más bajo", buildJpeg({ height: 255 }), "image/jpeg", 422, "invalid_photo"],
  ["uno que pesa más", buildJpeg({ bytes: LIMIT + 1 }), "image/jpeg", 413, "payload_too_large"],
])("no acepta %s, y se queda la que había", async (_case, bytes, type, status, code) => {
  const jpeg = buildJpeg();
  await photo.save(jpeg);

  const rejected = await photo.save(bytes, type);

  expect(rejected).toMatchObject(failsWith(status, code));
  expect(await photo.bytes()).toEqual(jpeg);
});

test("cada quien tiene la suya: otra persona no la ve, no la cambia ni la quita", async () => {
  const mine = buildJpeg();
  await photo.save(mine);
  const other = photoOf(await signedInClient("beto"));
  const before = await other.bytes();

  await other.save(buildJpeg({ bytes: 3_000 }));
  await other.remove();

  expect(before).toBeUndefined();
  expect(await photo.bytes()).toEqual(mine);
});
