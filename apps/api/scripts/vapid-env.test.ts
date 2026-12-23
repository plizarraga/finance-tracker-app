import { expect, test } from "vite-plus/test";
import { authorizationFor, readVapid } from "../src/core/web-push/vapid.ts";
import { buildVapidEnv } from "./vapid-env.ts";

/** Lo que recibe el Worker al cargar ese texto. */
const load = (text: string) =>
  Object.fromEntries(
    text
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );

test("genera llaves con las que el Worker puede firmar, con la dirección de la app de asunto", async () => {
  const vapid = readVapid(load(await buildVapidEnv("https://app.example.com/registrar")));

  expect(vapid).toMatchObject({ subject: "https://app.example.com" });
  expect(vapid && (await authorizationFor("https://fcm.googleapis.com/x", vapid))).toContain(
    `k=${vapid?.publicKey}`,
  );
});

test("cada vez son otras", async () => {
  const first = await buildVapidEnv("https://app.example.com");

  const second = await buildVapidEnv("https://app.example.com");

  expect(second).not.toBe(first);
});

test.each(["", "ana@example.com", "mailto:ana@example.com", "http://app.example.com"])(
  "rechaza «%s» como dirección de la app",
  async (url) => {
    await expect(buildVapidEnv(url)).rejects.toThrow("https://");
  },
);
