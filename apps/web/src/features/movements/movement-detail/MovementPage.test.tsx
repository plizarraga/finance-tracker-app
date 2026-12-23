import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type Category, localDate, type Movement } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildMovement } from "../test/movement.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const GROCERIES = buildMovement({
  date: "2026-11-03",
  categoryId: testId(201),
  templateId: testId(301),
  templateDueDate: "2026-11-01",
});

let movements: Movement[];
let categories: Category[];
let sent: { method: string; id: string; body: unknown }[];
let requests: string[];
let answer: () => unknown;
let pending: Promise<never> | undefined;

beforeEach(() => {
  movements = [GROCERIES];
  categories = [
    buildCategory({ id: testId(201), name: "Hogar" }),
    buildCategory({ id: testId(202), name: "Comida" }),
  ];
  sent = [];
  pending = undefined;
  answer = () => undefined;
  const record =
    (method: string, respond: (body: object, id: string) => unknown) =>
    (_query: unknown, body: unknown, id: string) => {
      sent.push({ method, id, body });
      return answer() ?? respond(body as object, id);
    };
  requests = stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: testId(101), name: "Nómina", openingDate: "2026-06-01" }),
        buildAccount({ id: testId(102), name: "Efectivo" }),
      ],
      categories: () => categories,
    }),
    "/templates": () => ({ templates: [] }),
    "/movements": () => pending ?? { movements, nextCursor: null },
    "/movements/totals": () => ({ totals: [] }),
    "POST /movements": record("POST", (body) => body),
    "PUT /movements/:id": record("PUT", (body, id) => ({ ...GROCERIES, ...body, id })),
    "DELETE /movements/:id": record("DELETE", () => undefined),
  });
});

const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);
const tap = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
/** Abre la hoja con el botón rojo del formulario y ahí toca uno de sus botones. */
const askAndTap = async (name: string, answer = name) => {
  await tap(name);
  const sheet = within(await screen.findByRole("dialog"));
  await userEvent.click(sheet.getByRole("button", { name: answer }));
};
async function openFirst(path = "/movimientos") {
  const router = openApp(path);
  await userEvent.click(await screen.findByRole("link", { name: /Despensa|Ajuste/ }));
  await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/movimientos\/0/));
  return router;
}
const isBack = (router: ReturnType<typeof openApp>) =>
  waitFor(() => expect(router.state.location.pathname).toBe("/movimientos"));

test("tocar una fila lo abre; guardar conserva su fecha original y vuelve", async () => {
  const router = await openFirst();
  expect((await field("Fecha")).value).toBe("2026-11-03");
  expect((await field("Monto")).value).toBe("845.00");
  const name = await field("Nombre");
  await userEvent.clear(name);
  await userEvent.type(name, "Súper");
  await tap("Guardar");
  await isBack(router);
  expect(sent).toEqual([
    {
      method: "PUT",
      id: GROCERIES.id,
      body: {
        type: "expense",
        name: "Súper",
        note: "",
        cents: 84_500,
        date: "2026-11-03",
        accountId: testId(101),
        categoryId: testId(201),
      },
    },
  ]);
});

test("la categoría se cambia en una hoja, y la archivada que tenía se puede conservar", async () => {
  categories = [
    buildCategory({ id: testId(201), name: "Hogar", archived: true }),
    buildCategory({ id: testId(202), name: "Comida" }),
  ];
  const router = await openFirst();
  await userEvent.click(await field("Categoría"));
  const sheet = within(await screen.findByRole("dialog", { name: "¿En qué fue?" }));
  expect(sheet.queryByLabelText("Buscar categoría")).toBeNull();
  await sheet.findByRole("button", { name: "Hogar (archivada)", pressed: true });
  await userEvent.click(sheet.getByRole("button", { name: "Comida" }));
  expect((await field("Categoría")).textContent).toBe("Comida");
  await tap("Guardar");
  await isBack(router);
  expect(sent[0]?.body).toMatchObject({ categoryId: testId(202) });
});

test("volver a abrirlo enseguida trae lo que se acaba de guardar", async () => {
  await openFirst();
  // La lista todavía no se actualiza.
  answer = () => {
    answer = () => undefined;
    pending = new Promise(() => {});
    return undefined;
  };
  const amount = await field("Monto");
  await userEvent.clear(amount);
  await userEvent.type(amount, "12.5");
  await tap("Guardar");
  await userEvent.click(await screen.findByRole("link", { name: /\$12\.50/ }));
  expect((await field("Monto")).value).toBe("12.50");
});

test("la fecha se puede cambiar, sin pasar de lo que acepta la API", async () => {
  const router = await openFirst();
  const date = await field("Fecha");
  expect(date.min).toBe("2026-06-01");
  fireEvent.change(date, { target: { value: "2026-05-31" } });
  await tap("Guardar");
  await screen.findByText(/cuando empieza la cuenta «Nómina»/);
  expect(sent).toEqual([]);
  fireEvent.change(date, { target: { value: "2026-11-05" } });
  await tap("Guardar");
  await isBack(router);
  expect(sent[0]?.body).toMatchObject({ date: "2026-11-05" });
});

test("se borra, y «Deshacer» en la lista lo deja igual, aunque su cuenta ya esté archivada", async () => {
  const router = await openFirst();
  await askAndTap("Borrar gasto");
  await isBack(router);
  await screen.findByText("Se borró Despensa");
  await tap("Deshacer");
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[0]).toMatchObject({ method: "DELETE", id: GROCERIES.id });
  expect(sent[1]?.body).toMatchObject({
    id: GROCERIES.id,
    restore: true,
    date: "2026-11-03",
    templateId: testId(301),
    templateDueDate: "2026-11-01",
  });
});

test("al deshacer, una compra que pasó a otro corte vuelve a ese corte", async () => {
  movements = [{ ...GROCERIES, statementDate: "2026-12-12" }];
  await openFirst();
  await askAndTap("Borrar gasto");
  await tap("Deshacer");
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.body).toMatchObject({ restore: true, statementDate: "2026-12-12" });
});

test("«Cancelar» cierra la hoja sin borrarlo ni salir, y conserva lo escrito", async () => {
  const router = await openFirst();
  await userEvent.type(await field("Nota"), "Con vales");
  await askAndTap("Borrar gasto", "Cancelar");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await field("Nota")).value).toBe("Con vales");
  expect(router.state.location.pathname).toBe(`/movimientos/${GROCERIES.id}`);
  expect(sent).toEqual([]);
});

test("confirmar con un doble toque lo borra una sola vez", async () => {
  const router = await openFirst();
  await tap("Borrar gasto");
  const sheet = within(await screen.findByRole("dialog"));
  await userEvent.dblClick(sheet.getByRole("button", { name: "Borrar gasto" }));
  await isBack(router);
  await screen.findByText("Se borró Despensa");
  expect(sent).toEqual([{ method: "DELETE", id: GROCERIES.id, body: undefined }]);
});

test.each<[string, Partial<Movement>, string]>([
  ["Borrar gasto", {}, "Deja de contar en el saldo de Nómina y en tus sumas."],
  ["Borrar ingreso", { type: "income" }, "Deja de contar en el saldo de Nómina y en tus sumas."],
  [
    "Borrar transferencia",
    { type: "transfer", categoryId: null, toAccountId: testId(102) },
    "Deja de contar en los saldos de Nómina y Efectivo.",
  ],
])("«%s» pregunta por su nombre y dice qué cambia", async (name, changes, description) => {
  movements = [{ ...GROCERIES, ...changes }];
  await openFirst();
  await tap(name);
  await screen.findByRole("dialog", { name: "¿Borrar «Despensa»?", description });
});

test("de ahí sale una plantilla nueva, sin fecha", async () => {
  const router = await openFirst();
  await tap("Guardar como plantilla");
  await waitFor(() => expect(router.state.location.pathname).toBe("/registrar/plantillas/nueva"));
  expect((await field("Nombre")).value).toBe("Despensa");
  expect((await field("Categoría")).textContent).toBe("Hogar");
  expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
  await userEvent.selectOptions(await field("Se repite"), "Cada mes");
  expect((await field("Próxima fecha")).value).toBe(localDate(new Date()));
});

test("uno de antes de que empezara su cuenta se ve sin botones y dice por qué", async () => {
  movements = [{ ...GROCERIES, date: "2026-05-20" }];
  await openFirst();
  await screen.findByText(/cuando empieza la cuenta «Nómina»/);
  screen.getByText("−$845.00");
  for (const name of ["Guardar", "Borrar gasto", "Guardar como plantilla"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
});

test("un ajuste se ve sin botones y dice por qué", async () => {
  movements = [buildMovement({ type: "adjustment", name: "", cents: -500 })];
  await openFirst();
  await screen.findByText(/ajuste/);
  expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
});

test("un rechazo de la API se ve, y no se sale", async () => {
  answer = () => fail(422, "Esa categoría está archivada.", "category_archived");
  await openFirst();
  await tap("Guardar");
  await screen.findByText("Esa categoría está archivada.");
  expect((await field("Categoría")).getAttribute("aria-invalid")).toBe("true");
});

test("por un enlace sin nada cargado dice que no lo encontró", async () => {
  openApp(`/movimientos/${GROCERIES.id}`);
  await screen.findByText("No se encontró este movimiento");
  expect(requests).not.toContain(`/movements/${GROCERIES.id}`);
});
