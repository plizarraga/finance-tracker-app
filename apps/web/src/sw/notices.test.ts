import type { PushMessage } from "contract";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { iconBadge, removeIconBadge } from "../test/icon-badge.ts";
import { addressOf, openNotice, readNotice, showPush } from "./notices.ts";

const ORIGIN = "https://app.example.com";
const CLOSING: PushMessage["notification"] = {
  title: "Toca cerrar el mes",
  body: "Marzo ya terminó. Cuadra tus cuentas y ciérralo.",
  navigate: `${ORIGIN}/cuentas/cierre/2027-03`,
  tag: "closing",
  lang: "es",
};
/** El mensaje que llega con ese aviso. Admite uno mal hecho. */
const messageWith = (notification: unknown) => JSON.stringify({ web_push: 8030, notification });

describe("al llegar un push", () => {
  const buildTray = () => ({ showNotification: vi.fn(async (_title: string) => {}) });
  const data = { text: () => messageWith(CLOSING) };

  test("si el navegador ya entendió el aviso, no enseña otro", async () => {
    const tray = buildTray();

    await showPush({ notification: { title: CLOSING.title }, data }, tray);

    expect(tray.showNotification).not.toHaveBeenCalled();
  });

  test.each([
    ["no conoce los declarativos", { data }],
    ["no lo entendió", { notification: null, data }],
  ])("si el navegador %s, lo enseña", async (_case, push) => {
    const tray = buildTray();

    await showPush(push, tray);

    expect(tray.showNotification).toHaveBeenCalledExactlyOnceWith(
      CLOSING.title,
      expect.objectContaining({ body: CLOSING.body, data: { url: CLOSING.navigate } }),
    );
  });

  test("sin datos enseña el genérico", async () => {
    const tray = buildTray();

    await showPush({ data: null }, tray);

    expect(tray.showNotification).toHaveBeenCalledExactlyOnceWith("Finanzas", expect.anything());
  });
});

describe("el número del ícono al llegar un push", () => {
  afterEach(removeIconBadge);
  const buildTray = () => ({ showNotification: vi.fn(async (_title: string) => {}) });
  const pushWith = (message: Record<string, unknown>) => ({
    data: { text: () => JSON.stringify({ notification: CLOSING, ...message }) },
  });

  test.each([
    ["en el mensaje", { app_badge: 3 }],
    ["dentro del aviso", { notification: { ...CLOSING, app_badge: 3 } }],
    ["en un mensaje declarativo", { web_push: 8030, app_badge: 3 }],
  ])("lo pone si viene %s", async (_case, message) => {
    const icon = iconBadge();

    await showPush(pushWith(message), buildTray());

    expect(icon.shown).toBe(3);
  });

  test("con cero lo borra", async () => {
    const icon = iconBadge({ shown: 3 });

    await showPush(pushWith({ app_badge: 0 }), buildTray());

    expect(icon.shown).toBeUndefined();
  });

  test.each([undefined, null, -1, 1.5, "3", "x", true, {}, 1e300])(
    "con %j lo deja como estaba y enseña el aviso",
    async (app_badge) => {
      const icon = iconBadge({ shown: 2 });
      const tray = buildTray();

      await showPush(pushWith({ app_badge }), tray);

      expect(icon.shown).toBe(2);
      expect(tray.showNotification).toHaveBeenCalledOnce();
    },
  );

  test("si el navegador ya entendió el aviso, lo pone él", async () => {
    const icon = iconBadge();

    await showPush({ notification: {}, ...pushWith({ app_badge: 3 }) }, buildTray());

    expect(icon.set).not.toHaveBeenCalled();
  });

  test("un mensaje ilegible no lo toca", async () => {
    const icon = iconBadge({ shown: 2 });

    await showPush({ data: { text: () => "{" } }, buildTray());

    expect(icon.shown).toBe(2);
  });

  test("si el navegador no lo tiene, enseña el aviso", async () => {
    const tray = buildTray();

    await showPush(pushWith({ app_badge: 3 }), tray);

    expect(tray.showNotification).toHaveBeenCalledOnce();
  });

  test("si el navegador lo rechaza, el aviso no falla", async () => {
    const icon = iconBadge();
    icon.set.mockRejectedValue(new DOMException("No", "NotAllowedError"));
    const tray = buildTray();

    await showPush(pushWith({ app_badge: 3 }), tray);

    expect(icon.set).toHaveBeenCalledOnce();
    expect(tray.showNotification).toHaveBeenCalledOnce();
  });
});

describe("lo que se muestra al llegar un aviso", () => {
  test("es su título y su texto, y guarda la dirección que abre", () => {
    const notice = readNotice(messageWith(CLOSING));

    expect(notice).toEqual({
      title: CLOSING.title,
      options: {
        body: CLOSING.body,
        tag: CLOSING.tag,
        icon: "/icon-192.png",
        lang: "es",
        data: { url: CLOSING.navigate },
      },
    });
  });

  test.each([
    ["vacío", undefined],
    ["sin texto", ""],
    ["que no es JSON", "{"],
    ["nulo", "null"],
    ["sin aviso", JSON.stringify({ web_push: 8030 })],
    ["con el aviso nulo", messageWith(null)],
    ["sin título", messageWith({ ...CLOSING, title: undefined })],
    ["con el título en blanco", messageWith({ ...CLOSING, title: " " })],
    ["con un texto que no es texto", messageWith({ ...CLOSING, body: 5 })],
  ])("un mensaje %s muestra uno genérico", (_case, text) => {
    const notice = readNotice(text);

    expect(notice).toMatchObject({
      title: "Finanzas",
      options: { body: "Abre la app para ver qué hay de nuevo.", data: { url: "/registrar" } },
    });
  });

  test("sin dirección ni etiqueta se muestra igual y abre el inicio", () => {
    const { title, body } = CLOSING;

    const notice = readNotice(messageWith({ title, body }));

    expect(notice).toMatchObject({ title, options: { body, data: { url: "/registrar" } } });
  });
});

describe("la ruta que abre", () => {
  test.each([
    ["/cuentas/cierre/2027-03", `${ORIGIN}/cuentas/cierre/2027-03`],
    ["/movimientos?texto=renta", `${ORIGIN}/movimientos?texto=renta`],
    [`${ORIGIN}/movimientos`, `${ORIGIN}/movimientos`],
    // Resueltas empiezan con `//`: abrirlas sin el origen llevaría a otro sitio.
    ["/.//ejemplo.com/cuentas", `${ORIGIN}//ejemplo.com/cuentas`],
    [`${ORIGIN}//ejemplo.com/cuentas`, `${ORIGIN}//ejemplo.com/cuentas`],
  ])("%s es de la app y se respeta", (url, expected) => {
    expect(addressOf(url, ORIGIN)).toBe(expected);
  });

  test.each([
    "https://ejemplo.com/cuentas",
    "//ejemplo.com/cuentas",
    "/\\ejemplo.com/cuentas",
    "javascript:alert(1)",
    "http://app.example.com/cuentas",
    "https://",
    "/api/v1/accounts",
    undefined,
    5,
  ])("%s no es de la app y abre el inicio", (url) => {
    expect(addressOf(url, ORIGIN)).toBe(`${ORIGIN}/registrar`);
  });
});

describe("al tocar el aviso", () => {
  const ADDRESS = CLOSING.navigate;

  /** Una ventana abierta de la app. */
  const buildWindow = (path: string) => ({
    url: `${ORIGIN}${path}`,
    focus: vi.fn(async () => {}),
    navigate: vi.fn(async (_url: string) => {}),
  });
  type AppWindow = ReturnType<typeof buildWindow>;
  /** Las ventanas que ve el service worker. Las de `uncontrolled` abrieron antes de que se activara. */
  const buildWindows = (controlled: AppWindow[], uncontrolled: AppWindow[] = []) => ({
    matchAll: async ({ includeUncontrolled = false }: ClientQueryOptions = {}) =>
      includeUncontrolled ? [...controlled, ...uncontrolled] : controlled,
    openWindow: vi.fn(async (_url: string) => {}),
  });

  test("sin ventanas abre una en la ruta", async () => {
    const windows = buildWindows([]);

    await openNotice(windows, ADDRESS);

    expect(windows.openWindow).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });

  test("con una ventana abierta la enfoca y la lleva a la ruta, sin abrir otra", async () => {
    const open = buildWindow("/registrar");
    const windows = buildWindows([open]);

    await openNotice(windows, ADDRESS);

    expect(open.focus).toHaveBeenCalledOnce();
    expect(open.navigate).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    expect(windows.openWindow).not.toHaveBeenCalled();
  });

  test("la que ya está en la ruta solo se enfoca, para no perder lo que se escribe", async () => {
    const other = buildWindow("/registrar");
    const there = buildWindow("/cuentas/cierre/2027-03?paso=2");

    await openNotice(buildWindows([other, there]), ADDRESS);

    expect(there.focus).toHaveBeenCalledOnce();
    expect(there.navigate).not.toHaveBeenCalled();
    expect(other.navigate).not.toHaveBeenCalled();
  });

  test("si el navegador no deja enfocarla, de todos modos la lleva a la ruta", async () => {
    const open = buildWindow("/registrar");
    open.focus.mockRejectedValue(new DOMException("No", "InvalidAccessError"));

    await openNotice(buildWindows([open]), ADDRESS);

    expect(open.navigate).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });

  test("a una que el service worker todavía no controla no la puede llevar: abre otra", async () => {
    const first = buildWindow("/registrar");
    const windows = buildWindows([], [first]);

    await openNotice(windows, ADDRESS);

    expect(first.navigate).not.toHaveBeenCalled();
    expect(windows.openWindow).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });
});
