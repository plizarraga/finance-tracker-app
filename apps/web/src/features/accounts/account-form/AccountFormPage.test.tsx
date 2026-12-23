import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type Account, createAccountSchema, updateAccountSchema } from "contract";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const CATALOG = "/cuentas/ajustes/cuentas-y-categorias";
const NEW = "/cuentas/ajustes/cuentas/nueva";
const CARD = makeAccount(testId(1), "Tarjeta", {
  kind: "credit",
  openingCents: -843000,
  openingDate: "2026-01-01",
});
const EDIT = `/cuentas/ajustes/cuentas/${CARD.id}`;

let accounts: Account[];
let created: (body: unknown) => unknown;
let edited: (body: unknown) => unknown;
let requests: string[];
const sent = { created: [] as unknown[], edited: [] as unknown[] };

beforeEach(() => {
  accounts = [CARD];
  sent.created = [];
  sent.edited = [];
  created = () => ({});
  edited = () => ({});
  requests = stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => ({ accounts }),
    "/categories": () => ({ categories: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "POST /accounts": (_, body) => {
      sent.created.push(createAccountSchema.parse(body));
      return created(body);
    },
    [`PATCH /accounts/${CARD.id}`]: (_, body) => {
      sent.edited.push(updateAccountSchema.parse(body));
      return edited(body);
    },
    [`POST /accounts/${CARD.id}/archive`]: () => {
      accounts = [{ ...CARD, archived: true }];
      return accounts[0];
    },
  });
});

const field = (name: string) => screen.findByLabelText<HTMLInputElement>(name);
const save = () => screen.getByRole("button", { name: "Guardar" });
const inCatalog = () => screen.findByRole("heading", { level: 1, name: "Cuentas y categorías" });

describe("cuenta nueva", () => {
  test("lo que se debía en una de crédito se escribe en positivo y se guarda negativo", async () => {
    const router = openApp(NEW);
    await userEvent.type(await field("Nombre"), "Azul");
    await userEvent.selectOptions(await field("Tipo"), "Tarjeta de crédito");
    await userEvent.type(await field("Lo que debías"), "1,250.50");
    fireEvent.change(await field("En esta fecha"), { target: { value: "2026-12-31" } });
    await userEvent.click(save());
    await inCatalog();
    expect(router.state.location.pathname).toBe(CATALOG);
    expect(sent.created).toEqual([
      {
        id: expect.any(String),
        name: "Azul",
        kind: "credit",
        openingCents: -125050,
        openingDate: "2026-12-31",
        earnsYield: false,
        statementDay: null,
        sortOrder: 0,
      },
    ]);
  });

  test("dos toques en Guardar cuentan como uno", async () => {
    let answer: (body: unknown) => void = () => {};
    created = () => new Promise((resolve) => (answer = resolve));
    openApp(NEW);
    await userEvent.type(await field("Nombre"), "Azul");
    const button = save();
    // Los dos antes de que React vuelva a pintar: el botón todavía no se ve deshabilitado.
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(sent.created).toHaveLength(1));
    answer({});
    await inCatalog();
    expect(sent.created).toHaveLength(1);
  });

  test("reintentar tras perder la conexión manda el mismo id, con lo escrito intacto", async () => {
    created = () => {
      throw new TypeError("Failed to fetch");
    };
    openApp(NEW);
    await userEvent.type(await field("Nombre"), "Azul");
    await userEvent.click(save());
    expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
    expect((await field("Nombre")).value).toBe("Azul");
    created = () => ({});
    await userEvent.click(save());
    await inCatalog();
    expect(sent.created).toHaveLength(2);
    expect(sent.created[1]).toEqual(sent.created[0]);
  });

  test("si la primera sí llegó y después se corrigió algo, corrige esa cuenta en vez de atorarse", async () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(CARD.id as ReturnType<Crypto["randomUUID"]>);
    created = () => fail(409, "Ese id ya se usó.", "id_already_used");
    openApp(NEW);
    await userEvent.type(await field("Nombre"), "Azul");
    await userEvent.click(save());
    await inCatalog();
    expect(sent.edited).toEqual([expect.objectContaining({ name: "Azul", openingCents: 0 })]);
    vi.restoreAllMocks();
  });

  test("sin nombre o con un monto que no es cantidad lo dice junto al campo y no lo manda", async () => {
    openApp(NEW);
    await userEvent.type(await field("Saldo inicial"), "mil");
    await userEvent.click(save());
    const name = await field("Nombre");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name);
    expect((await field("Saldo inicial")).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(sent.created).toEqual([]);
  });
});

describe("día de corte", () => {
  test("solo lo lleva una de crédito, y se guarda como número", async () => {
    openApp(NEW);
    await userEvent.type(await field("Nombre"), "Azul");
    expect(screen.queryByLabelText("Día de corte")).toBeNull();
    await userEvent.selectOptions(await field("Tipo"), "Tarjeta de crédito");
    await userEvent.selectOptions(await field("Día de corte"), "12");
    await userEvent.click(save());
    await inCatalog();
    expect(sent.created).toEqual([expect.objectContaining({ statementDay: 12 })]);
  });

  test("una que ya lo tiene abre con él y se le puede quitar", async () => {
    accounts = [{ ...CARD, statementDay: 12 }];
    openApp(EDIT);
    expect((await field("Día de corte")).value).toBe("12");
    await userEvent.selectOptions(await field("Día de corte"), "Sin capturar");
    await userEvent.click(save());
    await inCatalog();
    expect(sent.edited).toEqual([expect.objectContaining({ statementDay: null })]);
  });

  test("si deja de ser de crédito no se manda", async () => {
    accounts = [{ ...CARD, statementDay: 12 }];
    openApp(EDIT);
    await userEvent.selectOptions(await field("Tipo"), "Efectivo");
    await userEvent.click(save());
    await inCatalog();
    expect(sent.edited).toEqual([expect.not.objectContaining({ statementDay: 12 })]);
  });
});

describe("cuenta que ya existe", () => {
  test("abre con lo guardado: la deuda, en positivo", async () => {
    openApp(EDIT);
    expect((await field("Nombre")).value).toBe("Tarjeta");
    expect((await field("Lo que debías")).value).toBe("8,430.00");
    expect((await field("En esta fecha")).value).toBe("2026-01-01");
    expect(screen.queryByLabelText("Da rendimientos")).toBeNull();
  });

  test.each([
    ["account_name_taken", 409, "Nombre"],
    ["opening_date_has_movements", 422, "En esta fecha"],
    ["month_closed", 422, "En esta fecha"],
  ])("el error %s sale junto a su campo", async (code, status, label) => {
    edited = () => fail(status, "Explica qué pasó.", code);
    openApp(EDIT);
    const name = await field("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "Repetida");
    await userEvent.click(save());
    const wrong = await field(label);
    await waitFor(() => expect(wrong.getAttribute("aria-invalid")).toBe("true"));
    const message = document.getElementById(wrong.getAttribute("aria-describedby") ?? "");
    expect(message?.textContent).toContain("Explica qué pasó.");
    expect(name.value).toBe("Repetida");
    // Al corregir ese campo, su error se va.
    fireEvent.change(wrong, { target: { value: label === "Nombre" ? "Otra" : "2026-02-01" } });
    await waitFor(() => expect(wrong.getAttribute("aria-invalid")).toBeNull());
  });

  test("al guardar se piden otra vez las cuentas y los movimientos", async () => {
    const router = openApp("/movimientos");
    await screen.findByText("Aún no hay movimientos");
    await router.navigate(EDIT);
    await field("Nombre");
    requests.length = 0;
    await userEvent.click(save());
    await inCatalog();
    expect(requests).toContain("/accounts");
    await router.navigate("/movimientos");
    await waitFor(() => expect(requests.some((r) => r.startsWith("/movements"))).toBe(true));
  });

  test("archivar pregunta, y al confirmar la pasa a las archivadas una sola vez", async () => {
    openApp(EDIT);
    await userEvent.click(await screen.findByRole("button", { name: "Archivar cuenta" }));
    const sheet = within(
      await screen.findByRole("dialog", {
        name: "¿Archivar «Tarjeta»?",
        description: "Ya no la puedes elegir al registrar. Sus movimientos se conservan.",
      }),
    );
    await userEvent.dblClick(sheet.getByRole("button", { name: "Archivar cuenta" }));
    await inCatalog();
    const archived = await screen.findByRole("region", { name: "Archivadas" });
    expect(archived.textContent).toContain("Tarjeta");
    expect(requests.filter((one) => one === `POST /accounts/${CARD.id}/archive`)).toHaveLength(1);
  });

  test("«Cancelar» no la archiva", async () => {
    openApp(EDIT);
    await userEvent.click(await screen.findByRole("button", { name: "Archivar cuenta" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(requests).not.toContain(`POST /accounts/${CARD.id}/archive`);
  });

  test("una dirección de una cuenta que no existe lo dice", async () => {
    openApp(`/cuentas/ajustes/cuentas/${testId(9)}`);
    await screen.findByText("Esta cuenta no existe");
  });
});
