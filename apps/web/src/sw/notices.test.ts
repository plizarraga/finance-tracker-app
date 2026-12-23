import type { PushMessage } from "contract";
import { describe, expect, test, vi } from "vite-plus/test";
import { addressOf, openNotice, readNotice } from "./notices.ts";

const ORIGIN = "https://app.example.com";
const CLOSING: PushMessage = {
  title: "Toca cerrar el mes",
  body: "Marzo ya terminó. Cuadra tus cuentas y ciérralo.",
  url: "/cuentas/cierre/2027-03",
  tag: "closing",
};

describe("lo que se muestra al llegar un aviso", () => {
  test("es su título y su texto, y guarda la ruta que abre", () => {
    const notice = readNotice(JSON.stringify(CLOSING));

    expect(notice).toEqual({
      title: CLOSING.title,
      options: {
        body: CLOSING.body,
        tag: CLOSING.tag,
        icon: "/icon-192.png",
        lang: "es",
        data: { url: CLOSING.url },
      },
    });
  });

  test.each([
    ["vacío", undefined],
    ["sin texto", ""],
    ["que no es JSON", "{"],
    ["nulo", "null"],
    ["sin título", JSON.stringify({ ...CLOSING, title: undefined })],
    ["con el título en blanco", JSON.stringify({ ...CLOSING, title: " " })],
    ["con un texto que no es texto", JSON.stringify({ ...CLOSING, body: 5 })],
  ])("un mensaje %s muestra uno genérico", (_case, text) => {
    const notice = readNotice(text);

    expect(notice).toMatchObject({
      title: "Finanzas",
      options: { body: "Abre la app para ver qué hay de nuevo.", data: { url: "/registrar" } },
    });
  });

  test("sin ruta ni etiqueta se muestra igual y abre el inicio", () => {
    const { title, body } = CLOSING;

    const notice = readNotice(JSON.stringify({ title, body }));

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
  const ADDRESS = `${ORIGIN}${CLOSING.url}`;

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
    const there = buildWindow(`${CLOSING.url}?paso=2`);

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
