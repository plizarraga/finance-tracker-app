import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDays, localDate, type Template } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { briefDate } from "@/shared/utils/dates";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildTemplate } from "../test/template.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const TODAY = localDate(new Date());
const YESTERDAY = addDays(TODAY, -1);
const PHONE = buildTemplate({ repeatMonths: 1, nextDate: TODAY, anchorDay: 31 });
const COFFEE = buildTemplate({ id: testId(302), name: "Café", cents: 5_750, lastUsedAt: 9 });
const GROCERIES = buildTemplate({ id: testId(303), name: "Despensa", cents: null, lastUsedAt: 8 });

let templates: Template[];
let sent: Record<string, unknown>[];
let api: Record<string, Parameters<typeof stubApi>[0][string]>;

beforeEach(() => {
  templates = [PHONE, COFFEE, GROCERIES];
  sent = [];
  api = {
    ...signedInApi({
      accounts: () => [buildAccount({ id: testId(101), name: "Nómina" })],
      categories: () => [buildCategory({ id: testId(201), name: "Servicios" })],
    }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/templates": () => ({ templates }),
    "POST /movements": (_query, body) => {
      sent.push(body as Record<string, unknown>);
      return { movement: body };
    },
    "DELETE /movements/:id": () => undefined,
  };
});

const notice = () =>
  screen
    .getAllByRole("status")
    .map((status) => status.textContent)
    .join("");
const row = async (name: RegExp) =>
  within(await screen.findByRole("main")).findByRole("button", { name });
const rowsIn = async (title: string) =>
  within(await screen.findByRole("region", { name: title }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
const button = (name: string) => screen.findByRole("button", { name });
const says = (text: string) => waitFor(() => expect(notice()).toContain(text));

test("arriba van todas las que tocan y debajo solo seis más, cada una con su cuenta", async () => {
  const late = buildTemplate({
    id: testId(304),
    name: "Agua",
    repeatMonths: 1,
    nextDate: YESTERDAY,
  });
  const others = Array.from({ length: 8 }, (_, i) =>
    buildTemplate({ id: testId(400 + i), name: `Otra ${i}`, cents: 1_000 }),
  );
  templates = [...others, PHONE, late];
  stubApi(api);
  openApp("/registrar");
  expect(await rowsIn("Te toca")).toEqual([
    "AguaNóminaGasto, −$300Ayer",
    "CelularNóminaGasto, −$300Hoy",
  ]);
  expect(await rowsIn("Plantillas")).toEqual(
    [0, 1, 2, 3, 4, 5].map((i) => `Otra ${i}NóminaGasto, −$10`),
  );
  expect(screen.getAllByRole("button", { name: /^Opciones de/ })).toHaveLength(2);
});

test("buscar encuentra cualquier plantilla y quita los círculos; al borrar, regresan", async () => {
  const others = Array.from({ length: 6 }, (_, i) =>
    buildTemplate({ id: testId(400 + i), name: `Otra ${i}`, lastUsedAt: 10 }),
  );
  templates = [...others, COFFEE];
  stubApi(api);
  openApp("/registrar");
  await row(/^Otra 0/);
  expect(screen.queryByRole("button", { name: /^Café/ })).toBeNull();
  await userEvent.type(screen.getByRole("searchbox", { name: "Buscar plantilla" }), "cafe");
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "CaféNóminaGasto, −$57.50",
  ]);
  expect(screen.queryByRole("link", { name: "Gasto" })).toBeNull();
  await userEvent.click(await button("Borrar búsqueda"));
  await screen.findByRole("link", { name: "Gasto" });
});

test("sin monto también dice su tipo", async () => {
  templates = [GROCERIES, { ...COFFEE, type: "income", cents: null, nextDate: TODAY }];
  stubApi(api);
  openApp("/registrar");
  expect(await rowsIn("Te toca")).toEqual(["CaféNóminaIngresoHoy"]);
  expect(await rowsIn("Plantillas")).toEqual(["DespensaNóminaGasto"]);
});

test("sin plantillas lo dice, y deja los círculos pero no el buscador", async () => {
  templates = [];
  stubApi(api);
  openApp("/registrar");
  await screen.findByText("Aún no hay plantillas");
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getByRole("link", { name: "Plantilla" })).toBeTruthy();
});

test.each([
  ["Gasto", "Gasto"],
  ["Ingreso", "Ingreso"],
  ["Transferir", "Transferencia"],
  ["Plantilla", "Nueva plantilla"],
])("el círculo «%s» abre «%s»", async (circle, title) => {
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await screen.findByRole("link", { name: circle }));
  await screen.findByRole("heading", { level: 1, name: title });
});

test("un toque registra con fecha de hoy la que tocaba, y dice «guardado» solo cuando la API responde", async () => {
  let respond = () => {};
  api["POST /movements"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    return new Promise((resolve) => (respond = () => resolve({ movement: body })));
  };
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Celular/));
  expect(notice()).toBe("Guardando…");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    type: "expense",
    name: "Celular",
    cents: 30_000,
    date: TODAY,
    templateId: PHONE.id,
    templateDueDate: TODAY,
  });
  act(() => respond());
  await says("Celular, $300 guardado");
});

test("«Deshacer» borra lo que se registró y vuelve a pedir plantillas", async () => {
  const requests = stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Café/));
  await says("Café, $57.50 guardado");
  requests.length = 0;
  await userEvent.click(await button("Deshacer"));
  await waitFor(() => expect(requests).toContain(`DELETE /movements/${String(sent[0]?.id)}`));
  await waitFor(() => expect(notice()).toBe(""));
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  expect(requests).toContain("/templates");
});

test("dos toques seguidos registran uno, aunque la respuesta llegue entre los dos", async () => {
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Café/));
  await says("guardado");
  await userEvent.click(await row(/^Café/));
  expect(sent).toHaveLength(1);
});

test("tocar otra mientras una se guarda registra las dos", async () => {
  let respond = () => {};
  api["POST /movements"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    if (sent.length > 1) return { movement: body };
    return new Promise((resolve) => (respond = () => resolve({ movement: body })));
  };
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Celular/));
  await userEvent.click(await row(/^Café/));
  await says("Café, $57.50 guardado");
  act(() => respond());
  expect(sent.map(({ name }) => name)).toEqual(["Celular", "Café"]);
});

test("sin red dice que no se guardó, y «Reintentar» manda exactamente lo mismo", async () => {
  let online = false;
  api["POST /movements"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    if (!online) throw new TypeError("Failed to fetch");
    return { movement: body };
  };
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Café/));
  await says("No se guardó Café.");
  online = true;
  await userEvent.click(await button("Reintentar"));
  await says("Café, $57.50 guardado");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test("sin respuesta, volver a tocarla manda lo mismo aunque la app se haya cerrado y la fecha avanzado", async () => {
  api["POST /movements"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    // Sí llegó: la plantilla ya pasó al mes que sigue.
    templates = [{ ...PHONE, nextDate: addDays(TODAY, 30) }, COFFEE];
    if (sent.length === 1) throw new TypeError("Failed to fetch");
    return { movement: body };
  };
  stubApi(api);
  const { unmount } = openApp("/registrar");
  await userEvent.click(await row(/^Celular/));
  await says("No se guardó Celular.");
  unmount();

  openApp("/registrar");
  const phone = await row(/^Celular/);
  expect(phone.textContent).toContain(briefDate(addDays(TODAY, 30), TODAY));
  expect(screen.queryByRole("region", { name: "Te toca" })).toBeNull();
  await userEvent.click(phone);
  await says("Celular, $300 guardado");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test("si la API no deja deshacer, dice por qué", async () => {
  api["DELETE /movements/:id"] = () => fail(409, "La plantilla cambió mientras tanto.");
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Café/));
  await says("guardado");
  await userEvent.click(await button("Deshacer"));
  await says("La plantilla cambió mientras tanto.");
});

test("sin monto, o con una cuenta archivada, abre el teclado en vez de registrar", async () => {
  api["/accounts"] = () => ({
    accounts: [
      buildAccount({ id: testId(101), name: "Nómina" }),
      buildAccount({ id: testId(102), name: "Vieja", archived: true }),
    ],
  });
  templates = [GROCERIES, buildTemplate({ accountId: testId(102) })];
  stubApi(api);
  const router = openApp("/registrar");
  await userEvent.click(await row(/^Despensa/));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/registrar/capturar/${GROCERIES.id}`),
  );
  await act(() => router.navigate("/registrar"));
  await userEvent.click(await row(/^Celular/));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/registrar/capturar/${PHONE.id}`),
  );
  expect(sent).toHaveLength(0);
});

test("«Saltar esta vez» pasa a la fecha que sigue, y deshacer la regresa", async () => {
  const next = addDays(TODAY, 30);
  api["POST /templates/:id/skip"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    templates = [{ ...PHONE, nextDate: next }, COFFEE];
    return { skipped: true, template: templates[0] };
  };
  api["PUT /templates/:id"] = (_query, body) => {
    sent.push(body as Record<string, unknown>);
    return PHONE;
  };
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await button("Opciones de Celular"));
  const sheet = await screen.findByRole("dialog", { name: "Celular" });
  expect(
    within(sheet)
      .getAllByRole("button")
      .map((item) => item.textContent),
  ).toEqual(["Cambiar monto o fecha", "Saltar esta vez", "Editar plantilla", ""]);
  await userEvent.click(await button("Saltar esta vez"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await says("Celular: se saltó esta vez");
  expect(sent).toEqual([{ dueDate: TODAY }]);
  await userEvent.click(await button("Deshacer"));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({
    name: "Celular",
    nextDate: TODAY,
    repeatMonths: 1,
    anchorDay: 31,
  });
});

test("si ya se había pasado en otro teléfono, dice que está al día y no ofrece deshacer", async () => {
  api["POST /templates/:id/skip"] = () => ({
    skipped: false,
    template: { ...PHONE, nextDate: addDays(TODAY, 30) },
  });
  stubApi(api);
  openApp("/registrar");
  await userEvent.click(await button("Opciones de Celular"));
  await userEvent.click(await button("Saltar esta vez"));
  await says("Celular ya estaba al día");
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

test("deshacer un salto no pisa una fecha que cambió después", async () => {
  api["POST /templates/:id/skip"] = () => ({
    skipped: true,
    template: { ...PHONE, nextDate: addDays(TODAY, 30) },
  });
  const requests = stubApi(api);
  openApp("/registrar");
  await userEvent.click(await button("Opciones de Celular"));
  await userEvent.click(await button("Saltar esta vez"));
  await says("se saltó");
  templates = [{ ...PHONE, nextDate: addDays(TODAY, 60) }];
  await userEvent.click(await button("Deshacer"));
  await says("La plantilla cambió mientras tanto.");
  expect(requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
});

test("al salir de la pantalla el aviso se va, y las listas se vuelven a pedir", async () => {
  const requests = stubApi(api);
  openApp("/registrar");
  await userEvent.click(await row(/^Café/));
  await says("guardado");
  await userEvent.click(screen.getByRole("link", { name: "Movimientos" }));
  await screen.findByRole("heading", { level: 1, name: "Movimientos" });
  await userEvent.click(screen.getByRole("link", { name: "Registrar" }));
  await screen.findByRole("link", { name: "Ver todas" });
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  expect(requests.filter((request) => request === "/accounts").length).toBeGreaterThan(1);
});

test("si no llegan las plantillas, ofrece reintentar", async () => {
  api["/templates"] = () => fail(400, "No se pudo leer.");
  stubApi(api);
  openApp("/registrar");
  expect((await screen.findByRole("alert")).textContent).toBe("No se pudo leer.");
  api["/templates"] = () => ({ templates });
  await userEvent.click(await button("Reintentar"));
  await screen.findByText("Celular");
});
