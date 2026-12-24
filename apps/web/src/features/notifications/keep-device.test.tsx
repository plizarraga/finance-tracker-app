import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signIn } from "@/features/auth/test/login-form";
import { signOut as confirmSignOut } from "@/features/auth/test/sign-out";
import { NOTIFICATIONS_PATH, SETTINGS_PATH } from "@/features/settings/settings-path";
import { REGISTER_PATH } from "@/core/config/paths";
import { follow, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi, USER } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { inTurn } from "./device.ts";
import { saveChoice } from "./device-choice.ts";
import { notificationsApi } from "./test/notifications-api.ts";
import { OLD_PUBLIC_KEY, PUBLIC_KEY, pushBrowser, removePushBrowser } from "./test/push-browser.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const HERE = "Recibir en este dispositivo";
const TEMPLATES = { "/templates": () => ({ templates: [] }) };
type Api = ReturnType<typeof notificationsApi>;

/** La API con la sesión de `person`: al entrar cambia por el correo escrito, y cerrar o entrar deja sin dispositivo. */
function signedIn(api: Api, change: Record<string, Handler> = {}) {
  let email: string | null = USER.email;
  const enter = (next: string | null) => {
    email = next;
    api.state.settings.deviceActive = false;
  };
  return stubApi({
    ...signedInApi(),
    ...TEMPLATES,
    ...api.handlers,
    "/session": () => (email ? { user: { ...USER, email } } : fail(401)),
    "POST /auth/sign-out": () => enter(null),
    "POST /auth/sign-in/email": (_query, body) => enter((body as { email: string }).email),
    ...change,
  });
}

const devicesSaved = (requests: string[]) =>
  requests.filter((request) => request === "PUT /notifications/device");
const untilSaved = (api: Api, count = 1) =>
  waitFor(() => {
    const saved = api.state.devices.length;
    if (saved !== count) throw new Error(`El dispositivo se ha guardado ${saved} veces`);
  });
/** Lo que se hace con el dispositivo va en fila: al llegar su turno, lo anterior ya terminó. */
const untilIdle = () => inTurn(async () => {});
const here = async () => await screen.findByRole<HTMLInputElement>("switch", { name: HERE });
const waitUntilOff = () => screen.findByText("Aquí no llega ningún aviso.");

async function signOut() {
  await confirmSignOut();
  await title("Inicia sesión");
}

afterEach(removePushBrowser);

describe("al abrir la app con la sesión iniciada", () => {
  // La persona de la sesión los encendió antes en este dispositivo.
  beforeEach(() => saveChoice(USER.email, true));

  test("si nadie ha elegido nada aquí, no activa nada aunque el permiso esté dado", async () => {
    localStorage.clear();
    pushBrowser({ permission: "granted" });
    const requests = signedIn(notificationsApi());

    openApp(REGISTER_PATH);

    await title("¿Qué registras?");
    await untilIdle();
    expect(devicesSaved(requests)).toEqual([]);
  });

  test("si la sesión pasa a otra persona mientras se suscribe, no lo guarda", async () => {
    const browser = pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    let email = USER.email;
    const requests = signedIn(api, { "/session": () => ({ user: { ...USER, email } }) });
    const subscribe = browser.subscribe.getMockImplementation()!;
    browser.subscribe.mockImplementation((options) => {
      email = "otra@example.com";
      return subscribe(options);
    });

    openApp(REGISTER_PATH);

    await waitFor(() => expect(browser.subscribe).toHaveBeenCalled());
    await untilIdle();
    expect(devicesSaved(requests)).toEqual([]);
    expect(browser.subscription).toBeUndefined();
  });

  test("si pasa a otra persona mientras se guarda, lo quita", async () => {
    const browser = pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    let email = USER.email;
    signedIn(api, {
      "/session": () => ({ user: { ...USER, email } }),
      "PUT /notifications/device": (...sent) => {
        email = "otra@example.com";
        return api.handlers["PUT /notifications/device"]!(...sent);
      },
    });

    openApp(REGISTER_PATH);

    await untilSaved(api);
    await untilIdle();
    expect(api.state.settings.deviceActive).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  /** Desde que se manda a guardar el dispositivo, la sesión contesta `answer`. `save` es lo que contesta guardarlo. */
  function confirmingWith(
    api: Api,
    answer: Handler,
    save = api.handlers["PUT /notifications/device"]!,
  ) {
    let isSaved = false;
    return signedIn(api, {
      "/session": (...sent) => (isSaved ? answer(...sent) : { user: USER }),
      "PUT /notifications/device": (...sent) => {
        isSaved = true;
        return save(...sent);
      },
    });
  }

  test.each<[string, Handler, Handler?]>([
    ["se pierde la confirmación", offline],
    ["la confirmación falla en el servidor", () => fail(500)],
    ["se pierden la respuesta y la confirmación", offline, offline],
  ])("ya activo, si al renovarlo %s, se queda encendido", async (_case, answer, save) => {
    pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    const api = notificationsApi({ deviceActive: true });
    const requests = confirmingWith(api, answer, save);

    openApp(NOTIFICATIONS_PATH);

    await waitFor(() => expect(devicesSaved(requests)).toHaveLength(1));
    await untilIdle();
    expect((await here()).checked).toBe(true);
    expect(requests).not.toContain("DELETE /notifications/device");
  });

  test("ya activo con otra suscripción, si la nueva se guarda y se pierde la confirmación, se queda", async () => {
    pushBrowser({ permission: "granted", subscribedWith: OLD_PUBLIC_KEY });
    const api = notificationsApi({ deviceActive: true });
    const requests = confirmingWith(api, offline);

    openApp(NOTIFICATIONS_PATH);

    await untilSaved(api);
    await untilIdle();
    expect((await here()).checked).toBe(true);
    expect(requests).not.toContain("DELETE /notifications/device");
  });

  test("ya activo con otra suscripción, si no se sabe si la nueva se guardó ni de quién es, la quita", async () => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: OLD_PUBLIC_KEY });
    const requests = confirmingWith(notificationsApi({ deviceActive: true }), offline, offline);

    openApp(NOTIFICATIONS_PATH);

    await waitFor(() => expect(devicesSaved(requests)).toHaveLength(1));
    await untilIdle();
    expect((await here()).checked).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  test.each<[string, Handler]>([
    ["es de otra persona", () => ({ user: { ...USER, email: "otra@example.com" } })],
    ["ya terminó", () => fail(401)],
  ])("ya activo, si al renovarlo la sesión %s, lo quita", async (_case, answer) => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    const api = notificationsApi({ deviceActive: true });
    const requests = confirmingWith(api, answer);

    openApp(REGISTER_PATH);

    await untilSaved(api);
    await untilIdle();
    expect(requests).toContain("DELETE /notifications/device");
    expect(browser.subscription).toBeUndefined();
  });

  test("al activarlo por primera vez, si se pierde la confirmación, lo quita", async () => {
    const browser = pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    confirmingWith(api, offline);

    openApp(REGISTER_PATH);

    await untilSaved(api);
    await untilIdle();
    expect(api.state.settings.deviceActive).toBe(false);
    expect(browser.subscription).toBeUndefined();
  });

  test("con el permiso dado se activa sin preguntar", async () => {
    const browser = pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    signedIn(api);

    openApp(REGISTER_PATH);

    await untilSaved(api);
    expect(api.state.devices[0]?.endpoint).toBe(browser.subscription?.endpoint);
    expect(browser.requestPermission).not.toHaveBeenCalled();
  });

  test.each(["default", "denied"] as const)(
    "con el permiso en «%s» no pide nada",
    async (permission) => {
      pushBrowser({ permission });
      const requests = signedIn(notificationsApi());

      openApp(REGISTER_PATH);

      await title("¿Qué registras?");
      expect(requests).not.toContain("/notifications");
    },
  );

  test("lo hace una vez, no en cada pantalla", async () => {
    pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    const requests = signedIn(api);
    openApp(SETTINGS_PATH);
    await untilSaved(api);

    await follow(/^Apariencia/);
    await title("Apariencia");

    expect(devicesSaved(requests)).toHaveLength(1);
  });

  test("ya activo, renueva la misma suscripción", async () => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    const api = notificationsApi({ deviceActive: true });
    signedIn(api);

    openApp(REGISTER_PATH);

    await untilSaved(api);
    expect(browser.subscribe).not.toHaveBeenCalled();
  });

  test.each([
    ["la llave del servidor cambió", OLD_PUBLIC_KEY, true],
    ["el servidor ya no la tiene, porque venció", PUBLIC_KEY, false],
  ])("si %s, sustituye la suscripción", async (_case, subscribedWith, deviceActive) => {
    const browser = pushBrowser({ permission: "granted", subscribedWith });
    const old = browser.subscription?.endpoint;
    const api = notificationsApi({ deviceActive });
    signedIn(api);

    openApp(REGISTER_PATH);

    await untilSaved(api);
    expect(api.state.devices[0]?.endpoint).not.toBe(old);
    expect(browser.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: PUBLIC_KEY,
    });
  });

  test("si falla, no estorba", async () => {
    pushBrowser({ permission: "granted" });
    const requests = signedIn(notificationsApi(), {
      "PUT /notifications/device": () => fail(503, "No se pudo.", "notifications_unavailable"),
    });

    openApp(REGISTER_PATH);

    await waitFor(() => expect(devicesSaved(requests)).toHaveLength(1));
    expect(await title("¿Qué registras?")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("si la persona lo apagó aquí, sigue apagado", async () => {
    pushBrowser({ permission: "granted" });
    const api = notificationsApi();
    signedIn(api);
    const { unmount } = openApp(NOTIFICATIONS_PATH);
    await untilSaved(api);
    await waitFor(async () => expect((await here()).checked).toBe(true));
    await userEvent.click(await here());
    await waitUntilOff();
    unmount();

    openApp(NOTIFICATIONS_PATH);
    await waitUntilOff();

    expect((await here()).checked).toBe(false);
    expect(api.state.devices).toHaveLength(1);
  });
});

describe("al terminar la sesión", () => {
  /** Preferencias con los avisos activados a mano en este dispositivo y uno a la vista. */
  async function openActivated() {
    const browser = pushBrowser();
    const api = notificationsApi();
    signedIn(api);
    const router = openApp(SETTINGS_PATH);
    await follow("Notificaciones");
    await userEvent.click(await here());
    await untilSaved(api);
    await screen.findByRole("button", { name: "Enviar uno de prueba" });
    browser.shown = ["Toca cerrar el mes"];
    await tap("Volver");
    return { browser, api, router };
  }

  test("cerrarla quita la suscripción y los avisos a la vista", async () => {
    const { browser } = await openActivated();

    await signOut();

    await waitFor(() => expect(browser.subscription).toBeUndefined());
    await waitFor(() => expect(browser.shown).toEqual([]));
  });

  test("si se cierra mientras se confirma de quién es, sigue cerrada", async () => {
    pushBrowser();
    const api = notificationsApi();
    const confirming = held({ user: USER });
    let isConfirming = false;
    const requests = signedIn(api, {
      "/session": () => (isConfirming ? confirming.respond() : { user: USER }),
    });
    const router = openApp(NOTIFICATIONS_PATH);
    await here();
    isConfirming = true;
    const sessionReads = () => requests.filter((request) => request === "/session").length;
    const before = sessionReads();
    await userEvent.click(await here());
    await waitFor(() => expect(sessionReads()).toBeGreaterThan(before));
    await act(() => router.navigate(SETTINGS_PATH));
    await signOut();

    await confirming.release();
    await untilIdle();

    expect(await title("Inicia sesión")).toBeTruthy();
  });

  test("abrir la app con la sesión vencida también", async () => {
    const browser = pushBrowser({ permission: "granted", subscribedWith: PUBLIC_KEY });
    browser.shown = ["Toca cerrar el mes"];
    signedIn(notificationsApi(), { "/session": () => fail(401) });

    openApp(REGISTER_PATH);
    await title("Inicia sesión");

    await waitFor(() => expect(browser.subscription).toBeUndefined());
    await waitFor(() => expect(browser.shown).toEqual([]));
  });

  test("al volver a entrar, la misma persona los recupera con otra suscripción", async () => {
    const { api } = await openActivated();
    await signOut();

    await signIn();

    await untilSaved(api, 2);
    expect(api.state.devices[1]?.endpoint).not.toBe(api.state.devices[0]?.endpoint);
  });

  test("a otra persona no se le activan: los tiene que encender ella", async () => {
    const { api, browser, router } = await openActivated();
    await signOut();

    await signIn("otra@example.com");
    await title("¿Qué registras?");
    await act(() => router.navigate(NOTIFICATIONS_PATH));
    await waitUntilOff();

    expect(browser.subscription).toBeUndefined();
    expect(api.state.devices).toHaveLength(1);
  });

  test("lo que queda guardado no dice de quién era", async () => {
    await openActivated();

    await signOut();

    expect(JSON.stringify(localStorage)).not.toContain(USER.email);
    expect(JSON.stringify(localStorage)).not.toContain("fcm.googleapis.com");
  });
});
