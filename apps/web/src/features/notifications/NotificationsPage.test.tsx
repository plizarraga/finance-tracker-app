import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { NOTIFICATIONS_PATH, SETTINGS_PATH } from "@/features/settings/settings-path";
import { alerts, button, follow, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { saveEmptyData } from "@/test/saved-data";
import { signedInApi, USER } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { inTurn } from "./device.ts";
import { DEVICE_CHOICE_KEY, saveChoice } from "./device-choice.ts";
import { notificationsApi } from "./test/notifications-api.ts";
import {
  appleBrowser,
  OLD_PUBLIC_KEY,
  PUBLIC_KEY,
  pushBrowser,
  removePushBrowser,
} from "./test/push-browser.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const HERE = "Recibir en este dispositivo";
const TEMPLATES = "Plantillas que tocan hoy";
const UNSUPPORTED = {
  status: 422,
  code: "push_service_not_supported",
  message: "Este navegador usa un servicio de avisos que la app no admite. Prueba con otro.",
};

const toggle = (name: string) => screen.findByRole<HTMLInputElement>("switch", { name });
const tapSwitch = async (name: string) => userEvent.click(await toggle(name));
/** Espera a que se termine de guardar y dice cómo quedó. */
const settled = async (name: string) => {
  await waitFor(() => {
    if (screen.getByRole("switch", { name }).ariaBusy === "true") throw new Error("Guardando");
  });
  return (await toggle(name)).checked;
};

type Api = ReturnType<typeof notificationsApi>;
/** Abre la pantalla con esa API. `change` son las rutas que responden otra cosa. */
function openPage(api: Api = notificationsApi(), change: Record<string, Handler> = {}) {
  const requests = stubApi({ ...signedInApi(), ...api.handlers, ...change });
  openApp(NOTIFICATIONS_PATH);
  return requests;
}
/** La pantalla con este dispositivo ya activo. */
function openActive(change?: Record<string, Handler>) {
  const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
  openPage(notificationsApi({ deviceActive: true }), change);
  return browser;
}

afterEach(() => {
  vi.useRealTimers();
  removePushBrowser();
});

test("se entra desde Preferencias", async () => {
  pushBrowser();
  stubApi({ ...signedInApi(), ...notificationsApi().handlers });
  openApp(SETTINGS_PATH);

  await follow("Notificaciones");

  expect(await title("Notificaciones")).toBeTruthy();
  expect(await toggle(HERE)).toBeTruthy();
});

describe("este dispositivo", () => {
  test("abrir la pantalla no pide permiso ni activa nada", async () => {
    const browser = pushBrowser();
    openPage();

    expect((await toggle(HERE)).checked).toBe(false);
    expect(browser.requestPermission).not.toHaveBeenCalled();
    expect(browser.subscribe).not.toHaveBeenCalled();
  });

  test("activarlo pide permiso y manda la dirección, las llaves y la zona", async () => {
    const browser = pushBrowser();
    const api = notificationsApi();
    openPage(api);

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(true);
    expect(browser.requestPermission).toHaveBeenCalledOnce();
    expect(api.state.devices).toEqual([
      {
        endpoint: browser.subscription?.endpoint,
        keys: browser.subscription?.toJSON().keys,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    ]);
  });

  test("apagarlo quita la suscripción del navegador y deja dicho que aquí no llega nada", async () => {
    const browser = openActive();

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(await screen.findByText("Aquí no llega ningún aviso.")).toBeTruthy();
    await waitFor(() => expect(browser.subscription).toBeUndefined());
  });

  test("mientras se activa lo dice, y otro toque no manda nada más", async () => {
    pushBrowser();
    const saving = held(notificationsApi({ deviceActive: true }).state.settings);
    const requests = openPage(undefined, { "PUT /notifications/device": saving.respond });
    await tapSwitch(HERE);
    expect(await screen.findByText("Activando…")).toBeTruthy();

    await tapSwitch(HERE);
    await saving.release();

    expect(await settled(HERE)).toBe(true);
    expect(requests.filter((request) => request.includes("/device"))).toHaveLength(1);
  });

  test.each([
    [UNSUPPORTED],
    [
      {
        status: 422,
        code: "too_many_devices",
        message:
          "Ya tienes avisos en 10 dispositivos. Desactívalos en alguno para activarlos aquí.",
      },
    ],
  ])(
    "si la API lo rechaza ($code), regresa, dice por qué y no deja la suscripción",
    async (error) => {
      const browser = pushBrowser();
      openPage(undefined, {
        "PUT /notifications/device": () => fail(error.status, error.message, error.code),
      });

      await tapSwitch(HERE);

      expect(await settled(HERE)).toBe(false);
      expect(alerts()).toEqual([error.message]);
      expect(browser.subscription).toBeUndefined();
    },
  );

  test("si no se puede apagar por falta de red, sigue encendido y lo dice", async () => {
    openActive({ "DELETE /notifications/device": offline });

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(true);
    expect(alerts()).toEqual(["No hay conexión. Revisa tu internet y vuelve a intentar."]);
  });

  test("si se perdió la respuesta al apagarlo, no se vuelve a activar solo", async () => {
    pushBrowser();
    const requests = openPage(undefined, { "DELETE /notifications/device": offline });
    await tapSwitch(HERE);
    await settled(HERE);
    await tapSwitch(HERE);
    await settled(HERE);
    cleanup();

    openApp(NOTIFICATIONS_PATH);

    expect(await settled(HERE)).toBe(true);
    await inTurn(async () => {});
    expect(requests.filter((request) => request === "PUT /notifications/device")).toHaveLength(1);
  });

  test.each([
    ["el permiso volvió a «preguntar»", { subscribedWith: PUBLIC_KEY }],
    ["el navegador perdió la suscripción", { permission: "granted" }],
    [
      "la suscripción es de otra llave del servidor",
      { permission: "granted", subscribedWith: OLD_PUBLIC_KEY },
    ],
  ] as const)(
    "si %s, dice que aquí no llega nada aunque el servidor lo tenga",
    async (_case, options) => {
      pushBrowser(options);
      openPage(notificationsApi({ deviceActive: true }));

      expect((await toggle(HERE)).checked).toBe(false);
      expect(screen.getByText("Aquí no llega ningún aviso.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Enviar uno de prueba" })).toBeNull();
    },
  );

  test("si la llave del servidor cambió y la suscripción nueva falla, queda apagado", async () => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: OLD_PUBLIC_KEY });
    browser.subscribe.mockRejectedValue(new DOMException("push service error", "AbortError"));
    openPage(notificationsApi({ deviceActive: true }));

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(alerts()).toHaveLength(1);
  });

  test("si la sesión ya es de otra persona al guardarlo, no se queda activo para ella", async () => {
    const browser = pushBrowser();
    const api = notificationsApi();
    let email = USER.email;
    openPage(api, {
      "/session": () => ({ user: { ...USER, email } }),
      "PUT /notifications/device": (...sent) => {
        email = "otra@example.com";
        return api.handlers["PUT /notifications/device"]!(...sent);
      },
    });

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(api.state.settings.deviceActive).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  test("si otra persona entró en otra pestaña, no le quita su suscripción", async () => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    let email = USER.email;
    const requests = openPage(undefined, { "/session": () => ({ user: { ...USER, email } }) });
    await toggle(HERE);
    email = "otra@example.com";

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(requests).not.toContain("PUT /notifications/device");
    expect(browser.subscription).toBeDefined();
  });

  test("si se pierde la confirmación después de guardarlo, lo quita", async () => {
    const browser = pushBrowser();
    const api = notificationsApi();
    let isSaved = false;
    openPage(api, {
      "/session": () => (isSaved ? offline() : { user: USER }),
      "PUT /notifications/device": (...sent) => {
        isSaved = true;
        return api.handlers["PUT /notifications/device"]!(...sent);
      },
    });

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(api.state.settings.deviceActive).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  test("con una sesión de hace rato, si otra persona entró en otra pestaña, no lo enciende para ella", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    pushBrowser();
    let email = USER.email;
    const requests = openPage(undefined, { "/session": () => ({ user: { ...USER, email } }) });
    await toggle(HERE);
    email = "otra@example.com";
    vi.setSystemTime(Date.now() + 10 * 60_000);

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(alerts()).toEqual(["La sesión cambió. Vuelve a intentar."]);
    expect(requests).not.toContain("PUT /notifications/device");
  });

  test("si el navegador no logra suscribirse, regresa y lo dice", async () => {
    const browser = pushBrowser();
    browser.subscribe.mockRejectedValue(new DOMException("push service error", "AbortError"));
    openPage();

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(alerts()).toEqual([
      "Este navegador no pudo activar los avisos. Revisa tu internet y vuelve a intentar.",
    ]);
  });

  test("si la persona cierra la pregunta sin contestar, se puede volver a intentar", async () => {
    pushBrowser({ answer: "default" });
    openPage();

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(alerts()).toEqual(["Falta tu permiso. Vuelve a intentar y elige «Permitir»."]);
  });

  test("si contesta que no, dice cómo permitirlo en vez de ofrecer el interruptor", async () => {
    const browser = pushBrowser({ answer: "denied" });
    openPage();

    await tapSwitch(HERE);

    expect((await screen.findByRole("alert")).textContent).toContain("Los avisos están bloqueados");
    expect(screen.queryByRole("switch", { name: HERE })).toBeNull();
    expect(browser.subscribe).not.toHaveBeenCalled();
  });

  test("al desbloquearlos y volver a la app, el interruptor aparece", async () => {
    const browser = pushBrowser({ permission: "denied" });
    openPage();
    await screen.findByText("Los avisos están bloqueados");

    browser.changePermission("default");

    expect((await toggle(HERE)).checked).toBe(false);
    expect(browser.requestPermission).not.toHaveBeenCalled();
  });
});

describe("antes de que se confirme la sesión", () => {
  beforeEach(saveEmptyData);

  /** La pantalla abierta con datos guardados. `session` es lo que contesta la sesión, o que no contesta. */
  const openUnconfirmed = (api: Api, session: Handler) =>
    openPage(api, { "/templates": () => ({ templates: [] }), "/session": session });

  test("encenderlo pide el permiso al tocar, sin esperar a la sesión", async () => {
    const browser = pushBrowser();
    openUnconfirmed(notificationsApi(), held().respond);

    await tapSwitch(HERE);

    expect(browser.requestPermission).toHaveBeenCalledOnce();
  });

  test("encenderlo espera a la sesión y queda encendido", async () => {
    pushBrowser();
    const api = notificationsApi();
    const session = held({ user: USER });
    openUnconfirmed(api, session.respond);

    await tapSwitch(HERE);
    await session.release();

    expect(await settled(HERE)).toBe(true);
    expect(alerts()).toEqual([]);
    expect(api.state.settings.deviceActive).toBe(true);
  });

  test("apagarlo espera a la sesión y no se vuelve a encender al confirmarse", async () => {
    await saveChoice(USER.email, true);
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    const api = notificationsApi({ deviceActive: true });
    const session = held({ user: USER });
    openUnconfirmed(api, session.respond);

    await tapSwitch(HERE);
    await session.release();
    await settled(HERE);
    await inTurn(async () => {});

    expect(await settled(HERE)).toBe(false);
    expect(api.state.settings.deviceActive).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  test("un tipo de aviso se ve como quedó", async () => {
    pushBrowser();
    const api = notificationsApi();
    openUnconfirmed(api, held().respond);

    await tapSwitch(TEMPLATES);

    expect(await settled(TEMPLATES)).toBe(false);
    expect(api.state.settings.preferences.templates).toBe(false);
  });

  test("si la persona no da permiso, lo dice sin esperar a la sesión", async () => {
    pushBrowser({ answer: "default" });
    openUnconfirmed(notificationsApi(), held().respond);

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(false);
    expect(alerts()).toEqual(["Falta tu permiso. Vuelve a intentar y elige «Permitir»."]);
  });

  const UNCONFIRMED: [string, boolean, Parameters<typeof pushBrowser>[0]][] = [
    ["encender", false, {}],
    ["apagar", true, { permission: "granted", subscribedWith: PUBLIC_KEY }],
  ];

  test.each(UNCONFIRMED)(
    "si no se puede confirmar al %s, regresa y lo dice",
    async (_action, deviceActive, options) => {
      pushBrowser(options);
      openUnconfirmed(notificationsApi({ deviceActive }), offline);

      await tapSwitch(HERE);

      expect(await settled(HERE)).toBe(deviceActive);
      expect(alerts()).toEqual(["No hay conexión. Revisa tu internet y vuelve a intentar."]);
    },
  );

  test.each(UNCONFIRMED)(
    "si no se puede confirmar al %s, no cambia nada",
    async (_action, deviceActive, options) => {
      await saveChoice(USER.email, deviceActive);
      const choice = localStorage.getItem(DEVICE_CHOICE_KEY);
      const browser = pushBrowser(options);
      const requests = openUnconfirmed(notificationsApi({ deviceActive }), offline);

      await tapSwitch(HERE);
      await settled(HERE);

      expect(requests.filter((request) => request.includes("/device"))).toEqual([]);
      expect(browser.subscribe).not.toHaveBeenCalled();
      expect(localStorage.getItem(DEVICE_CHOICE_KEY)).toBe(choice);
    },
  );
});

describe("cuando aquí no se puede", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15";
  const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  test("un navegador sin avisos lo dice, y las preferencias siguen ahí", async () => {
    openPage();

    expect(await screen.findByText("Este navegador no recibe avisos")).toBeTruthy();
    expect(await toggle(TEMPLATES)).toBeTruthy();
    expect(screen.queryByRole("switch", { name: HERE })).toBeNull();
  });

  test.each([
    ["iPhone", IPHONE],
    ["iPad, que se presenta como Mac", IPAD],
  ])("un %s sin la app instalada enseña cómo agregarla", async (_name, userAgent) => {
    appleBrowser(userAgent);
    openPage();

    expect(await screen.findByText("Primero agrega la app a tu inicio")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  test("con la app ya instalada en un iPhone viejo, no pide instalarla otra vez", async () => {
    appleBrowser(IPHONE, { standalone: true });
    openPage();

    expect(await screen.findByText("Este navegador no recibe avisos")).toBeTruthy();
  });

  test("si el servidor no tiene llaves, no ofrece interruptores", async () => {
    pushBrowser();
    openPage(notificationsApi({ publicKey: null }));

    expect(await screen.findByText(/Los avisos no están disponibles por ahora/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("los avisos que se quieren", () => {
  test("apagar uno lo guarda y no toca los demás", async () => {
    pushBrowser();
    const api = notificationsApi({ preferences: { assistants: false } });
    openPage(api);

    await tapSwitch(TEMPLATES);

    expect(await settled(TEMPLATES)).toBe(false);
    expect(api.state.settings.preferences).toEqual({
      templates: false,
      cardPayments: true,
      monthClosing: true,
      assistants: false,
    });
  });

  test("si no se guarda, regresa y lo dice", async () => {
    pushBrowser();
    openPage(undefined, { "PATCH /notifications/preferences": offline });

    await tapSwitch(TEMPLATES);

    const message = "No hay conexión. Revisa tu internet y vuelve a intentar.";
    expect(await settled(TEMPLATES)).toBe(true);
    expect(alerts()).toEqual([message]);
    expect(screen.getByRole("switch", { description: new RegExp(message) })).toBe(
      await toggle(TEMPLATES),
    );
  });

  test("dos cambios seguidos se quedan, aunque la primera respuesta llegue al final", async () => {
    pushBrowser();
    const { settings } = notificationsApi({ preferences: { templates: false } }).state;
    const first = held(settings);
    const second = { ...settings, preferences: { ...settings.preferences, monthClosing: false } };
    openPage(undefined, {
      "PATCH /notifications/preferences": (_query, body) =>
        "templates" in (body as object) ? first.respond() : second,
    });
    await tapSwitch(TEMPLATES);
    await tapSwitch("Cierre de mes");
    await settled("Cierre de mes");

    await first.release();

    expect(await settled(TEMPLATES)).toBe(false);
    expect(await settled("Cierre de mes")).toBe(false);
  });
});

describe("el aviso de prueba", () => {
  const SEND = "Enviar uno de prueba";

  test("solo se ofrece con este dispositivo activo", async () => {
    pushBrowser();
    openPage();
    await toggle(HERE);

    expect(screen.queryByRole("button", { name: SEND })).toBeNull();
  });

  test("al enviarlo dice que va en camino", async () => {
    openActive();

    await tap(SEND);

    expect(await screen.findByText("Enviado. Llega en unos segundos.")).toBeTruthy();
  });

  test("si no salió lo dice, y el dispositivo sigue activo", async () => {
    const message = "El aviso no salió. Vuelve a intentar en unos minutos.";
    openActive({ "POST /notifications/test": () => fail(502, message, "push_failed") });

    await tap(SEND);

    await waitFor(() => expect(alerts()).toEqual([message]));
    expect((await toggle(HERE)).checked).toBe(true);
    expect((await button(SEND)).disabled).toBe(false);
  });

  test("si el dispositivo venció, queda apagado y al activarlo se suscribe de nuevo", async () => {
    const message = "Este dispositivo dejó de recibir avisos. Vuelve a activarlos.";
    const api = notificationsApi({ deviceActive: true });
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    openPage(api, {
      "POST /notifications/test": () => {
        api.state.settings.deviceActive = false;
        return fail(409, message, "device_expired");
      },
    });
    const expired = browser.subscription?.endpoint;
    await tap(SEND);
    await waitFor(() => expect(alerts()).toEqual([message]));

    await tapSwitch(HERE);

    expect(await settled(HERE)).toBe(true);
    expect(browser.subscription?.endpoint).not.toBe(expired);
  });
});

describe("al cargar", () => {
  test("mientras llega, lo dice", async () => {
    openPage(undefined, { "/notifications": () => new Promise(() => {}) });

    expect(await screen.findByText("Cargando tus avisos")).toBeTruthy();
  });

  test("sin red lo dice, y reintentar la trae", async () => {
    pushBrowser();
    const api = notificationsApi();
    const answers: Handler[] = [offline];
    openPage(api, {
      "/notifications": (...sent) => (answers.pop() ?? api.handlers["/notifications"]!)(...sent),
    });

    await tap("Reintentar");

    expect(await toggle(HERE)).toBeTruthy();
  });
});
