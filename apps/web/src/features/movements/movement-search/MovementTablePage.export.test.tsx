import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInApi } from "@/test/signed-in-api";
import { alerts, button, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { buildMovement } from "../test/movement.factory.ts";
import { buildTotal } from "../test/total.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

/** Los archivos que se le dieron a la persona. */
let saved: string[] = [];

beforeEach(() => {
  saved = [];
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") });
  onDesktop();
  // jsdom no descarga: aquí se ve con qué nombre se guardaría.
  URL.createObjectURL = () => "blob:movimientos";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const csv = () => new Response("Fecha,Tipo\r\n");

function exportApi({ file = csv as Handler, isEmpty = false } = {}) {
  return stubApi({
    ...signedInApi({ accounts: () => [], categories: () => [] }),
    "/movements": () => ({ movements: isEmpty ? [] : [buildMovement()], nextCursor: null }),
    "/movements/totals": () => ({ totals: isEmpty ? [] : [buildTotal({ key: "2026-12" })] }),
    "/movements/export": file,
  });
}

test.each([
  {
    what: "el mes",
    path: "/movimientos",
    label: "Descargar diciembre de 2026",
    request: "/movements/export?from=2026-12-01&to=2026-12-31",
    file: "movimientos-2026-12-diciembre.csv",
  },
  {
    what: "el año",
    path: "/movimientos?mes=2025-03&ver=anio",
    label: "Descargar 2025",
    request: "/movements/export?from=2025-01-01&to=2025-12-31",
    file: "movimientos-2025-completo.csv",
  },
  {
    what: "lo buscado",
    path: "/movimientos?q=Caf%C3%A9&mes=2026-12",
    label: "Descargar «Café» en diciembre de 2026",
    request: "/movements/export?q=Caf%C3%A9&from=2026-12-01&to=2026-12-31",
    file: "movimientos-2026-12-diciembre-cafe.csv",
  },
  {
    what: "lo buscado en el año",
    path: "/movimientos?q=Caf%C3%A9&mes=2026-12&ver=anio",
    label: "Descargar «Café» en 2026",
    request: "/movements/export?q=Caf%C3%A9&from=2026-01-01&to=2026-12-31",
    file: "movimientos-2026-completo-cafe.csv",
  },
  {
    what: "todo",
    path: "/movimientos?q=uber&mes=2026-12",
    label: "Descargar todo el historial",
    request: "/movements/export",
    file: "movimientos-historial-al-2026-12-22.csv",
  },
])("descarga $what: el botón lo dice y el archivo lleva su nombre", async (example) => {
  const requests = exportApi();
  openApp(example.path);

  await tap(example.label);

  await waitFor(() => expect(saved).toEqual([example.file]));
  expect(requests).toContain(example.request);
});

test.each([
  { text: "1½ kg", file: "movimientos-2026-12-diciembre-1-kg.csv" },
  { text: "½", file: "movimientos-2026-12-diciembre-busqueda.csv" },
])("en el nombre del archivo, «$text» solo deja letras sin acento y números", async (example) => {
  const requests = exportApi();
  openApp(`/movimientos?q=${encodeURIComponent(example.text)}&mes=2026-12`);

  await tap(`Descargar «${example.text}» en diciembre de 2026`);

  await waitFor(() => expect(saved).toEqual([example.file]));
  // La búsqueda va como se escribió.
  const sent = requests.find((request) => request.startsWith("/movements/export")) ?? "";
  expect(new URL(sent, "https://app.example.com").searchParams.get("q")).toBe(example.text);
});

test("mientras baja lo dice y no deja pedir otra", async () => {
  const file = held(csv());
  exportApi({ file: file.respond });
  openApp("/movimientos");

  await tap("Descargar diciembre de 2026");

  expect(await button("Descargando…")).toHaveProperty("disabled", true);
  expect(await button("Descargar todo el historial")).toHaveProperty("disabled", true);
});

test("sin conexión lo dice, y el mismo botón reintenta", async () => {
  const network = { file: offline as Handler };
  exportApi({ file: (...sent) => network.file(...sent) });
  openApp("/movimientos");
  await tap("Descargar diciembre de 2026");
  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
  network.file = csv;

  await tap("Descargar diciembre de 2026");

  await waitFor(() => expect(saved).toEqual(["movimientos-2026-12-diciembre.csv"]));
  expect(alerts()).toEqual([]);
});

test("con la sesión vencida pide entrar otra vez y no guarda nada", async () => {
  exportApi({ file: () => fail(401, "Tu sesión terminó.", "unauthorized") });
  openApp("/movimientos");

  await tap("Descargar diciembre de 2026");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(saved).toEqual([]);
});

test("un mes vacío no ofrece su archivo, pero sí el historial", async () => {
  exportApi({ isEmpty: true });

  openApp("/movimientos");

  expect(await button("Descargar todo el historial")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /diciembre de 2026/ })).toBeNull();
});
