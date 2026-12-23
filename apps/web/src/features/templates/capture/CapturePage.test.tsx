import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  type Account,
  addDays,
  type Category,
  createMovementSchema,
  localDate,
  type Movement,
  type Template,
} from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { shortDate } from "@/shared/utils/dates";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import type { BlankCaptureState } from "../template-paths.ts";
import { buildTemplate } from "../test/template.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const TODAY = localDate(new Date());
const GROCERIES = buildTemplate({ id: testId(303), name: "Despensa", cents: null });
const PHONE = buildTemplate();
const CHECKING = testId(101);
const CASH = testId(102);

let templates: Template[];
let accounts: Account[];
let categories: Category[];
/** El último movimiento de cada tipo, de donde sale la cuenta que se propone. */
let last: Record<string, Movement>;
let sent: Record<string, unknown>[];
let answer: (body: unknown) => unknown;
let requests: string[];

beforeEach(() => {
  templates = [GROCERIES, PHONE];
  accounts = [
    buildAccount({ id: CHECKING, name: "Nómina" }),
    buildAccount({ id: CASH, name: "Efectivo" }),
    buildAccount({ id: testId(103), name: "Vieja", archived: true }),
  ];
  categories = [
    buildCategory({ id: testId(201), name: "Servicios" }),
    buildCategory({ id: testId(202), name: "Comida" }),
    buildCategory({ id: testId(203), name: "Sueldo", kind: "income" }),
    buildCategory({ id: testId(204), name: "Antigua", archived: true }),
  ];
  last = {};
  sent = [];
  answer = (movement) => ({ movement });
  requests = stubApi({
    ...signedInApi({ accounts: () => accounts, categories: () => categories }),
    "/templates": () => ({ templates }),
    "/movements": ({ type = "" }) => ({
      movements: last[type] ? [last[type]] : [],
      nextCursor: null,
    }),
    "/movements/totals": () => ({ totals: [] }),
    "POST /movements": (_query, body) => {
      sent.push(createMovementSchema.parse(body));
      return answer(body);
    },
    "DELETE /movements/:id": () => undefined,
  });
});
afterEach(() => void vi.useRealTimers());

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const tap = async (name: string | RegExp) => userEvent.click(await button(name));
const type = async (keys: string) => {
  for (const key of keys) await tap(key === "." ? "Punto decimal" : key === "<" ? "Borrar" : key);
};
const figure = () => screen.getByLabelText("Monto").textContent;
const capture = (id = GROCERIES.id) => openApp("/registrar", `/registrar/capturar/${id}`);
const options = async (title: string) =>
  within(await screen.findByRole("dialog", { name: title }))
    .getAllByRole("button")
    .map((item) => item.textContent)
    .filter(Boolean);

describe("con una plantilla", () => {
  test("se teclea el monto, se guarda con hoy y se confirma con su nombre y su cuenta", async () => {
    capture();
    await type("845.5");
    expect(figure()).toBe("$845.5");
    await tap("Guardar");
    expect(await screen.findByText("−$845.50")).toBeTruthy();
    expect(screen.getByText("Despensa, Nómina")).toBeTruthy();
    expect(sent).toEqual([
      expect.objectContaining({
        type: "expense",
        name: "Despensa",
        cents: 84_550,
        date: TODAY,
        accountId: CHECKING,
        categoryId: testId(201),
        templateId: GROCERIES.id,
      }),
    ]);
    expect(screen.queryByRole("button", { name: "Guardar como plantilla" })).toBeNull();
  });

  test("«Deshacer» lo borra y vuelve a lo tecleado; guardarlo otra vez es otro movimiento", async () => {
    capture();
    await type("99");
    await tap("Guardar");
    await tap("Deshacer");
    await button("Guardar");
    expect(requests).toContain(`DELETE /movements/${String(sent[0]?.id)}`);
    expect(figure()).toBe("$99");
    await tap("Guardar");
    await button("Listo");
    expect(sent).toHaveLength(2);
    expect(sent[1]?.id).not.toBe(sent[0]?.id);
  });

  test("con monto lo trae puesto: el primer número lo reemplaza y borrar lo corrige", async () => {
    const router = capture(PHONE.id);
    await button("Guardar");
    expect(figure()).toBe("$300");
    await userEvent.keyboard("4.5");
    expect(figure()).toBe("$4.5");
    await act(() => router.navigate("/registrar"));
    await act(() => router.navigate(`/registrar/capturar/${PHONE.id}`));
    await button("Guardar");
    await userEvent.keyboard("{Backspace}5");
    expect(figure()).toBe("$305");
    await userEvent.keyboard("{Enter}");
    await button("Listo");
    expect(sent[0]).toMatchObject({ cents: 30_500 });
  });

  test("en el teclado físico la coma de los miles se ignora", async () => {
    capture();
    await button("Guardar");
    await userEvent.keyboard("1,234.5");
    expect(figure()).toBe("$1,234.5");
  });

  test("en cero no guarda", async () => {
    capture();
    const save = await button("Guardar");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(save);
    expect(sent).toEqual([]);
  });

  test("el nombre se cambia tocando el título, solo en este movimiento", async () => {
    capture();
    await tap(/^Despensa/);
    const name = await screen.findByRole("textbox", { name: "Nombre" });
    await userEvent.type(name, ": pilas");
    await tap("Listo");
    await button(/^Despensa: pilas/);
    await type("50");
    await tap("Guardar");
    await screen.findByText("Despensa: pilas, Nómina");
    expect(sent[0]).toMatchObject({ name: "Despensa: pilas" });
    expect(requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
  });

  test("una atrasada se guarda con hoy y dice qué fecha cumple", async () => {
    const due = addDays(TODAY, -4);
    templates = [buildTemplate({ repeatMonths: 1, nextDate: due, anchorDay: 1 })];
    capture(PHONE.id);
    await tap("Guardar");
    await button("Listo");
    expect(sent[0]).toMatchObject({ date: TODAY, templateDueDate: due });
  });

  test("la fecha se cambia a ayer o a otro día", async () => {
    capture();
    await type("5");
    await tap("Hoy");
    expect(await options("¿Cuándo fue?")).toEqual(["Hoy", "Ayer", "Listo"]);
    await tap("Ayer");
    await tap("Ayer");
    const other = addDays(TODAY, -40);
    const date = await screen.findByLabelText("Otra fecha");
    fireEvent.change(date, { target: { value: addDays(TODAY, -4) } });
    fireEvent.change(date, { target: { value: other } });
    await tap("Listo");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await button(new RegExp(shortDate(other)));
    await tap("Guardar");
    await button("Listo");
    expect(sent[0]).toMatchObject({ date: other });
  });

  test("una fecha a medias o que no se acepta no se aplica, y dice por qué", async () => {
    capture();
    await tap("Hoy");
    const date = await screen.findByLabelText("Otra fecha");
    for (const [value, error] of [
      ["", "Elige una fecha."],
      [addDays(TODAY, 40), "Todavía no llega ese día."],
      ["2023-12-31", "Elige del 1 de enero de 2024 en adelante."],
    ] as const) {
      fireEvent.change(date, { target: { value } });
      await tap("Listo");
      await screen.findByText(error);
    }
    await tap("Cerrar");
    await button("Hoy");
  });

  test("abierta desde ayer trae hoy, pero no cambia la fecha que se eligió", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 23, 50) });
    capture();
    await type("5");
    const pass = (day: number) => {
      vi.setSystemTime(new Date(2026, 11, day, 8));
      fireEvent(document, new Event("visibilitychange"));
    };
    pass(23);
    await tap("Hoy");
    await tap("Ayer");
    pass(24);
    await button(/22 dic/);
    await tap("Guardar");
    await button("Listo");
    expect(sent[0]).toMatchObject({ date: "2026-12-22" });
  });

  test("sin red no se guarda, y «Reintentar» manda lo mismo aunque ya sea otro día", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 23, 50) });
    answer = () => {
      throw new TypeError("Failed to fetch");
    };
    capture();
    await type("5");
    await tap("Guardar");
    expect((await screen.findByRole("alert")).textContent).toContain("No se guardó");
    vi.setSystemTime(new Date(2026, 11, 23, 0, 5));
    fireEvent(document, new Event("visibilitychange"));
    answer = (movement) => ({ movement });
    await tap("Reintentar");
    await button("Listo");
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]).toMatchObject({ date: "2026-12-22" });
  });

  test("dos toques en Guardar son uno", async () => {
    capture();
    await type("5");
    const save = await button("Guardar");
    act(() => {
      save.click();
      save.click();
    });
    await button("Listo");
    expect(sent).toHaveLength(1);
  });

  test("con la cuenta o la categoría archivada lo dice y pide elegir otra", async () => {
    templates = [buildTemplate({ accountId: testId(103), categoryId: testId(204) })];
    capture(PHONE.id);
    await screen.findByText("La cuenta «Vieja» está archivada. Elige otra.");
    await screen.findByText("La categoría «Antigua» está archivada. Elige otra.");
    await tap("Elige la cuenta");
    expect(await options("¿Con qué pagaste?")).toEqual(["Nómina", "Efectivo"]);
    await tap("Efectivo");
    await tap("Elige la categoría");
    expect(await options("¿En qué fue?")).toEqual(["Comida", "Servicios"]);
    await tap("Comida");
    await tap("Guardar");
    await button("Listo");
    expect(sent[0]).toMatchObject({ accountId: CASH, categoryId: testId(202) });
  });

  test("si se sale mientras guarda, el resultado se ve en Registrar", async () => {
    let respond = () => {};
    answer = (movement) => new Promise((resolve) => (respond = () => resolve({ movement })));
    const router = capture();
    await type("5");
    await tap("Guardar");
    await waitFor(() => expect(sent).toHaveLength(1));
    await act(() => router.navigate(-1));
    await screen.findByText("Guardando…");
    act(() => respond());
    await screen.findByText("Despensa, $5 guardado");
    expect(sent).toHaveLength(1);
    await button("Deshacer");
  });

  test("si la API lo rechaza se ve su mensaje", async () => {
    answer = () => fail(409, "Esa fecha ya está registrada.", "template_already_recorded");
    capture(PHONE.id);
    await tap("Guardar");
    expect((await screen.findByRole("alert")).textContent).toBe("Esa fecha ya está registrada.");
    await button("Guardar");
  });

  test("si su categoría se archivó mientras tanto, aparece con el error para cambiarla", async () => {
    answer = () => fail(422, "Está archivada.", "category_archived");
    capture(PHONE.id);
    await tap("Guardar");
    await screen.findByRole("button", { name: /^Categoría/, description: "Está archivada." });
  });

  test("una plantilla que ya no existe lo dice", async () => {
    capture(testId(999));
    await screen.findByText("Esta plantilla ya no existe");
  });
});

describe("sin plantilla", () => {
  const other = () => openApp("/registrar", "/registrar/otro");

  test("propone la cuenta del último gasto y pide la categoría antes de guardar", async () => {
    last.expense = buildMovement({ accountId: CASH });
    other();
    await button(/Efectivo/);
    await type("120");
    await tap("Elige la categoría");
    expect(await options("¿En qué fue?")).toEqual(["Comida", "Servicios"]);
    await tap("Comida");
    await tap("Guardar");
    await screen.findByText("Comida, Efectivo");
    expect(sent).toEqual([
      {
        id: expect.any(String),
        type: "expense",
        name: "",
        note: "",
        cents: 12_000,
        date: TODAY,
        accountId: CASH,
        categoryId: testId(202),
      },
    ]);
  });

  describe("con más de 12 categorías", () => {
    const chooseCategory = async () => {
      categories = Array.from({ length: 13 }, (_, i) =>
        buildCategory({ id: testId(500 + i), name: i === 0 ? "Farmacia y más" : `Categoría ${i}` }),
      );
      other();
      await type("1");
      await tap("Elige la categoría");
      return screen.findByLabelText("Buscar categoría");
    };

    test("se buscan por inicio de palabra, sin acentos, y se elige una", async () => {
      const search = await chooseCategory();
      expect(document.activeElement).not.toBe(search);
      await userEvent.type(search, "MAS far");
      expect(await options("¿En qué fue?")).toEqual(["Farmacia y más"]);
      await tap("Farmacia y más");
      await tap("Guardar");
      await screen.findByText("Farmacia y más, Nómina");
      expect(sent[0]).toMatchObject({ categoryId: testId(500) });
    });

    test("si no hay ninguna lo dice, y borrar la búsqueda las regresa", async () => {
      await userEvent.type(await chooseCategory(), "macia");
      await screen.findByText("Ninguna categoría se llama así.");
      expect(await options("¿En qué fue?")).toEqual([]);
      await tap("Borrar búsqueda");
      expect(await options("¿En qué fue?")).toHaveLength(13);
    });
  });

  test("si la última cuenta ya se archivó, propone la primera activa", async () => {
    last.expense = buildMovement({ accountId: testId(103) });
    other();
    await button(/Nómina/);
  });

  test("cambiar el tipo olvida la categoría y propone la cuenta de ese tipo", async () => {
    last.income = buildMovement({ type: "income", accountId: CASH });
    other();
    await type("9");
    await tap("Elige la categoría");
    await tap("Comida");
    await tap("Gasto");
    expect(await options("¿Qué es?")).toEqual(["Gasto", "Ingreso", "Transferencia"]);
    await tap("Ingreso");
    await button(/Efectivo/);
    await tap("Elige la categoría");
    expect(await options("¿De qué fue?")).toEqual(["Sueldo"]);
  });

  test("una transferencia pide a dónde va, y no puede ser la misma cuenta", async () => {
    other();
    await tap("Gasto");
    await tap("Transferencia");
    await type("70");
    await tap("Elige a dónde va");
    expect(await options("¿A dónde va?")).toEqual(["Efectivo"]);
    await tap("Efectivo");
    await tap(/^Sale de: ?Nómina/);
    await tap("Efectivo");
    await tap("Elige a dónde va");
    await tap("Nómina");
    await tap("Guardar");
    await screen.findByText("De Efectivo a Nómina");
    expect(sent[0]).toMatchObject({
      type: "transfer",
      accountId: CASH,
      toAccountId: CHECKING,
    });
    expect(sent[0]).not.toHaveProperty("categoryId");
  });

  test("lleva nombre si se quiere, y de ahí sale una plantilla nueva sin fecha", async () => {
    const router = other();
    await tap("Nombre");
    await userEvent.type(await screen.findByRole("textbox", { name: "Nombre" }), "Pilas{Enter}");
    await button(/Pilas/);
    await type("35");
    await tap("Elige la categoría");
    await tap("Comida");
    await tap("Guardar");
    await screen.findByText("Pilas, Nómina");
    expect(sent[0]).toMatchObject({ name: "Pilas" });
    await tap("Guardar como plantilla");
    await waitFor(() => expect(router.state.location.pathname).toBe("/registrar/plantillas/nueva"));
    const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);
    expect((await field("Nombre")).value).toBe("Pilas");
    expect((await field("Monto")).value).toBe("35.00");
    expect((await field("Categoría")).textContent).toBe("Comida");
    expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
  });

  test("si no llega el uso reciente, las categorías se ofrecen por nombre", async () => {
    vi.stubGlobal(
      "fetch",
      (
        (real) => (input: string, init?: RequestInit) =>
          input.includes("/totals") ? Promise.resolve(fail()) : real(input, init)
      )(fetch),
    );
    other();
    await type("1");
    await tap("Elige la categoría");
    expect(await options("¿En qué fue?")).toEqual(["Comida", "Servicios"]);
  });
});

describe("sin plantilla, desde una pantalla que sabe qué falta", () => {
  const CUTOFF = addDays(TODAY, -3);
  const openFrom = async () => {
    const router = openApp("/cuentas");
    await screen.findByText("Nómina");
    const start = {
      type: "expense",
      cents: 18000,
      accountId: CASH,
      returnTo: "/cuentas",
      cutoff: { date: CUTOFF, note: "Entraría en el siguiente corte." },
    } satisfies BlankCaptureState["start"];
    await act(() => router.navigate("/registrar/otro", { state: { start } }));
    await button("Volver");
    return router;
  };

  test("abre con el tipo, el monto y la cuenta, y al guardar regresa con «Deshacer»", async () => {
    const router = await openFrom();
    expect(figure()).toBe("$180");
    await button(/Efectivo/);
    await tap("Categoría");
    await tap("Comida");
    await tap("Guardar");
    await screen.findByText("Comida, $180 guardado");
    expect(router.state.location.pathname).toBe("/cuentas");
    expect(sent).toEqual([
      expect.objectContaining({ type: "expense", cents: 18000, accountId: CASH, date: TODAY }),
    ]);
    await tap("Deshacer");
    await waitFor(() =>
      expect(requests).toContainEqual(expect.stringMatching(/^DELETE \/movements/)),
    );
  });

  test.each(["income", "transfer"] as const)(
    "con solo el tipo («%s») abre sin monto, y al guardar regresa",
    async (kind) => {
      const router = openApp("/movimientos");
      await screen.findByText("Aún no hay movimientos");
      const start = { type: kind, returnTo: "/movimientos" };
      await act(() => router.navigate("/registrar/otro", { state: { start } }));
      await button("Guardar");
      expect(figure()).toBe("$0");
      await type("20");
      await tap(kind === "income" ? "Elige la categoría" : "Elige a dónde va");
      await tap(kind === "income" ? "Sueldo" : "Efectivo");
      await tap("Guardar");
      await waitFor(() => expect(router.state.location.pathname).toBe("/movimientos"));
      expect(sent).toEqual([expect.objectContaining({ type: kind, cents: 2_000, date: TODAY })]);
    },
  );

  test("avisa mientras la fecha cae después del límite", async () => {
    await openFrom();
    await screen.findByText("Entraría en el siguiente corte.");
    await tap("Hoy");
    fireEvent.change(await screen.findByLabelText("Otra fecha"), { target: { value: CUTOFF } });
    await tap("Listo");
    await waitFor(() => expect(screen.queryByText("Entraría en el siguiente corte.")).toBeNull());
  });

  test("volver sin guardar regresa a esa pantalla", async () => {
    const router = await openFrom();
    await tap("Volver");
    await waitFor(() => expect(router.state.location.pathname).toBe("/cuentas"));
  });
});

test.each([
  ["month_closed", /Hoy$/],
  ["date_before_opening", /Hoy$/],
  ["account_archived", /^Cuenta/],
  ["category_archived", /^Categoría/],
])(
  "si la API responde %s, el error sale junto a su campo y se puede repetir",
  async (code, name) => {
    openApp("/registrar/otro");
    await type("5");
    await tap("Categoría");
    await tap("Comida");
    answer = () => fail(422, "No se puede.", code);
    await tap("Guardar");
    await screen.findByRole("button", { name, description: "No se puede." });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    answer = (movement) => ({ movement });
    await tap("Guardar");
    await button("Listo");
  },
);
