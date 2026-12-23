import { beforeEach, expect, test } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createNotifications } from "./test/notifications.ts";

const ALL_ON = { templates: true, cardPayments: true, monthClosing: true, assistants: true };

let ana: TestClient;
beforeEach(async () => {
  ana = await signedInClient("ana");
});

test.each(["templates", "cardPayments", "monthClosing", "assistants"] as const)(
  "apagar «%s» deja encendidos los demás",
  async (kind) => {
    const res = await createNotifications(ana).prefer({ [kind]: false });

    expect(res).toMatchObject({ status: 200, body: { preferences: { ...ALL_ON, [kind]: false } } });
  },
);

test("un cambio conserva los anteriores y vale en todas las sesiones", async () => {
  const notifications = createNotifications(ana);
  const other = createNotifications(await ana.openSession());
  await notifications.prefer({ templates: false, assistants: false });

  await notifications.prefer({ templates: true });

  expect((await other.get()).preferences).toEqual({ ...ALL_ON, assistants: false });
});

test("las de una persona no cambian las de otra", async () => {
  const his = createNotifications(await signedInClient("beto"));

  await createNotifications(ana).prefer({ templates: false });

  expect((await his.get()).preferences).toEqual(ALL_ON);
});

test("un aviso que no existe se rechaza", async () => {
  const change = { ofertas: true } as unknown as { templates: boolean };

  const res = await createNotifications(ana).prefer(change);

  expect(res).toMatchObject(failsWith(400, "invalid_request"));
});
