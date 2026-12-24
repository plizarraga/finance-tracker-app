import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Template } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { REGISTER_PATH } from "@/core/config/paths";
import { signOut } from "@/features/auth/test/sign-out";
import { NOTIFICATIONS_PATH, SETTINGS_PATH, THEME_PATH } from "@/features/settings/settings-path";
import { NOON, PHONE_DUE } from "@/features/templates/test/december-templates";
import { resumeAt, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import type { SettingsChange } from "./test/notification-settings.factory.ts";
import { iconBadge, removeIconBadge } from "@/test/icon-badge";
import { notificationsApi } from "./test/notifications-api.ts";
import { OLD_PUBLIC_KEY, PUBLIC_KEY, pushBrowser, removePushBrowser } from "./test/push-browser.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => {
  removeIconBadge();
  removePushBrowser();
  vi.useRealTimers();
});

/** Hoy es 22 de diciembre. */
const LATE = { ...PHONE_DUE, id: testId(311), name: "Renta", nextDate: "2026-10-03" };
const TOMORROW = { ...PHONE_DUE, id: testId(312), name: "Internet", nextDate: "2026-12-23" };

type Setup = {
  templates?: Template[];
  settings?: SettingsChange;
  browser?: Parameters<typeof pushBrowser>[0];
  handlers?: Record<string, Handler>;
};
/** La app con la sesión iniciada y, si no se dice otra cosa, los avisos activos en este dispositivo. */
function prepare({ templates = [PHONE_DUE, LATE], settings, browser, handlers }: Setup = {}) {
  pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY, ...browser });
  const requests = stubApi({
    ...signedInApi(),
    ...notificationsApi({ deviceActive: true, ...settings }).handlers,
    "/templates": () => ({ templates }),
    "POST /auth/sign-out": () => undefined,
    ...handlers,
  });
  const untilAsked = (path: string) => waitFor(() => expect(requests).toContain(path));
  return { requests, untilAsked };
}
const untilShown = (icon: ReturnType<typeof iconBadge>, count: number | undefined) =>
  waitFor(() => expect(icon.shown).toBe(count));
/** Deja que termine lo que siguió a las respuestas que ya llegaron. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("con los avisos activos aquí", () => {
  test("cuenta las que tocan, desde cualquier pantalla", async () => {
    const icon = iconBadge();
    prepare({ templates: [PHONE_DUE, LATE, TOMORROW] });

    openApp(THEME_PATH);

    await untilShown(icon, 2);
  });

  test("sin ninguna que toque borra el que había", async () => {
    const icon = iconBadge({ shown: 3 });
    prepare({ templates: [TOMORROW] });

    openApp(THEME_PATH);

    await untilShown(icon, undefined);
  });

  test("al cambiar el día con la app abierta cuenta las que empiezan a tocar", async () => {
    const icon = iconBadge();
    prepare({ templates: [PHONE_DUE, TOMORROW] });
    openApp(THEME_PATH);
    await untilShown(icon, 1);

    resumeAt(new Date("2026-12-23T08:00:00"));

    await untilShown(icon, 2);
  });

  test("al volver a la app corrige el que dejó un aviso, aunque la cuenta sea la misma", async () => {
    const icon = iconBadge();
    prepare();
    openApp(THEME_PATH);
    await untilShown(icon, 2);
    icon.shown = 5;

    fireEvent(document, new Event("visibilitychange", { bubbles: true }));

    await untilShown(icon, 2);
  });
});

describe("mientras no se sabe cuántas tocan no cambia el que había", () => {
  test("al cargar las plantillas", async () => {
    const icon = iconBadge({ shown: 4 });
    const list = held({ templates: [PHONE_DUE] });
    const { untilAsked } = prepare({ handlers: { "/templates": list.respond } });
    openApp(THEME_PATH);
    await title("Apariencia");
    await untilAsked("/templates");
    await untilAsked("/notifications");
    await settle();
    const whileLoading = [icon.shown, [...icon.set.mock.calls], [...icon.clear.mock.calls]];

    await list.release();

    expect(whileLoading).toEqual([4, [], []]);
    await untilShown(icon, 1);
  });

  test.each<[string, Record<string, Handler>, string]>([
    ["si las plantillas fallan", { "/templates": () => fail(400) }, REGISTER_PATH],
    ["si los avisos fallan", { "/notifications": () => fail(400) }, NOTIFICATIONS_PATH],
    ["sin conexión al abrir", { "/session": offline, "/templates": offline }, REGISTER_PATH],
  ])("%s", async (_case, handlers, path) => {
    const icon = iconBadge({ shown: 4 });
    prepare({ handlers });

    openApp(path);

    await screen.findByRole("button", { name: "Reintentar" });
    await settle();
    expect(icon.set).not.toHaveBeenCalled();
    expect(icon.clear).not.toHaveBeenCalled();
  });
});

describe("no lo pone", () => {
  test.each<[string, Setup]>([
    ["con los avisos apagados aquí", { settings: { deviceActive: false } }],
    ["con el aviso de plantillas apagado", { settings: { preferences: { templates: false } } }],
    ["sin permiso", { browser: { permission: "default" } }],
    ["sin una suscripción con la llave actual", { browser: { subscribedWith: OLD_PUBLIC_KEY } }],
  ])("%s, y borra el que había", async (_case, setup) => {
    const icon = iconBadge({ shown: 2 });
    const { untilAsked } = prepare(setup);

    openApp(THEME_PATH);

    await untilAsked("/templates");
    await untilShown(icon, undefined);
    await settle();
    expect(icon.set).not.toHaveBeenCalled();
  });
});

describe("lo borra", () => {
  test("al cerrar sesión", async () => {
    const icon = iconBadge();
    prepare();
    openApp(SETTINGS_PATH);
    await untilShown(icon, 2);

    await signOut();

    await title("Inicia sesión");
    await untilShown(icon, undefined);
  });

  test("al abrir la app con la sesión vencida", async () => {
    const icon = iconBadge({ shown: 2 });
    prepare({ handlers: { "/session": () => fail(401) } });

    openApp(THEME_PATH);

    await title("Inicia sesión");
    await untilShown(icon, undefined);
  });

  test.each(["Recibir en este dispositivo", "Plantillas que tocan hoy"])(
    "al apagar «%s», y vuelve al encenderlo",
    async (name) => {
      const icon = iconBadge();
      prepare();
      openApp(NOTIFICATIONS_PATH);
      await untilShown(icon, 2);
      const control = await screen.findByRole("switch", { name });

      await userEvent.click(control);
      await untilShown(icon, undefined);
      await userEvent.click(control);

      await untilShown(icon, 2);
    },
  );
});

describe("nunca estorba", () => {
  test("si el navegador no lo tiene, la app abre igual y no pide los avisos por él", async () => {
    const { requests } = prepare();

    openApp(THEME_PATH);

    expect(await title("Apariencia")).toBeTruthy();
    await settle();
    expect(requests).not.toContain("/notifications");
  });

  test("si el navegador lo rechaza, la app sigue", async () => {
    const icon = iconBadge();
    icon.set.mockRejectedValue(new DOMException("No", "NotAllowedError"));
    icon.clear.mockRejectedValue(new DOMException("No", "NotAllowedError"));
    prepare();
    openApp(SETTINGS_PATH);
    await waitFor(() => expect(icon.set).toHaveBeenCalledWith(2));

    await tap("Cerrar sesión");

    expect(await screen.findByRole("dialog", { name: "¿Cerrar sesión?" })).toBeTruthy();
  });
});
