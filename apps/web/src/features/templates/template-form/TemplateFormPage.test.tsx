import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDays, localDate, type Template } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildTemplate } from "../test/template.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const TODAY = localDate(new Date());
const LIST = "/registrar/plantillas";
const MONTHLY = buildTemplate({ repeatMonths: 1, nextDate: "2026-12-22", anchorDay: 22 });

/** Lo que hay en la API; las pruebas lo cambian como si fuera desde otro lado. */
let templates: Template[];
let sent: { method: string; body: Record<string, unknown> }[];
let answer: () => unknown;

beforeEach(() => {
  templates = [MONTHLY];
  sent = [];
  answer = () => undefined;
  const save = (method: string) => (_query: unknown, body: unknown, id: string) => {
    sent.push({ method, body: body as Record<string, unknown> });
    return answer() ?? { ...buildTemplate(), ...(body as object), ...(id && { id }) };
  };
  stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: testId(101), name: "Nómina" }),
        buildAccount({ id: testId(102), name: "Efectivo" }),
        buildAccount({ id: testId(103), name: "Vieja", archived: true }),
      ],
      categories: () => [
        buildCategory({ id: testId(201), name: "Servicios" }),
        buildCategory({ id: testId(202), name: "Comida" }),
        buildCategory({ id: testId(203), name: "Sueldo", kind: "income" }),
      ],
    }),
    "/templates": () => ({ templates }),
    "/movements/totals": () => ({ totals: [] }),
    "POST /templates": save("POST"),
    "PUT /templates/:id": save("PUT"),
    "DELETE /templates/:id": (_query, _body, id) => {
      sent.push({ method: "DELETE", body: { id } });
      return undefined;
    },
  });
});
afterEach(() => void vi.useRealTimers());

const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);
const fill = async (label: string, text: string) => {
  const input = await field(label);
  await userEvent.clear(input);
  if (text) await userEvent.type(input, text);
};
const choose = async (label: string, option: string) =>
  userEvent.selectOptions(await field(label), option);
const tap = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
const chooseCategory = async (name: string) => {
  await userEvent.click(await field("Categoría"));
  const sheet = within(await screen.findByRole("dialog"));
  await userEvent.click(await sheet.findByRole("button", { name }));
};
const optionsOf = async (label: string) =>
  within(await field(label))
    .getAllByRole("option")
    .map((option) => option.textContent);
const isBack = (router: ReturnType<typeof openApp>) =>
  waitFor(() => expect(router.state.location.pathname).toBe(LIST));

describe("nueva", () => {
  const create = () => openApp(LIST, `${LIST}/nueva`);

  test("sin repetición no enseña ni guarda fecha, y sin monto lo pregunta cada vez", async () => {
    const router = create();
    await fill("Nombre", "Café");
    expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
    await chooseCategory("Comida");
    await choose("Cuenta", "Efectivo");
    await tap("Guardar");
    await isBack(router);
    expect(sent).toEqual([
      {
        method: "POST",
        body: {
          id: expect.any(String),
          type: "expense",
          name: "Café",
          cents: null,
          accountId: testId(102),
          categoryId: testId(202),
          note: "",
          pinned: false,
          repeatMonths: null,
          nextDate: null,
        },
      },
    ]);
  });

  test("al activar que se repite aparece hoy, y se puede cambiar", async () => {
    const router = create();
    await fill("Nombre", "Luz");
    await fill("Monto", "1,250.50");
    await chooseCategory("Servicios");
    await choose("Cuenta", "Nómina");
    await choose("Se repite", "Otro");
    expect((await field("Próxima fecha")).value).toBe(TODAY);
    await fill("Cada cuántos meses", "2");
    const date = addDays(TODAY, 9);
    fireEvent.change(await field("Próxima fecha"), { target: { value: date } });
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({ cents: 125_050, repeatMonths: 2, nextDate: date });
  });

  test("si se quita la repetición se guarda sin fecha", async () => {
    const router = create();
    await fill("Nombre", "Luz");
    await chooseCategory("Servicios");
    await choose("Cuenta", "Nómina");
    await choose("Se repite", "Cada mes");
    await choose("Se repite", "No");
    expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({ repeatMonths: null, nextDate: null });
  });

  test("dice qué falta, y no ofrece lo archivado ni categorías de otro tipo", async () => {
    create();
    await tap("Guardar");
    await screen.findByText("Escribe un nombre.");
    screen.getByText("Elige una categoría.");
    screen.getByText("Elige una cuenta.");
    expect(sent).toEqual([]);
    expect(await optionsOf("Cuenta")).toEqual(["Elige una", "Nómina", "Efectivo"]);
    await choose("Tipo", "Ingreso");
    expect((await field("Categoría")).textContent).toBe("Elige una");
    await userEvent.click(await field("Categoría"));
    const sheet = within(await screen.findByRole("dialog", { name: "¿De qué fue?" }));
    await sheet.findByRole("button", { name: "Sueldo" });
    expect(sheet.queryByRole("button", { name: "Comida" })).toBeNull();
  });

  test("una transferencia lleva destino, distinto del origen", async () => {
    const router = create();
    await choose("Tipo", "Transferencia");
    await fill("Nombre", "Retiro");
    await choose("Sale de", "Nómina");
    await choose("A dónde va", "Nómina");
    await tap("Guardar");
    await screen.findByText("Elige otra cuenta.");
    await choose("A dónde va", "Efectivo");
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({ type: "transfer", toAccountId: testId(102) });
    expect(sent[0]?.body).not.toHaveProperty("categoryId");
  });

  test("sin red lo dice y reintentar manda lo mismo", async () => {
    answer = () => {
      throw new TypeError("Failed to fetch");
    };
    const router = create();
    await fill("Nombre", "Café");
    await chooseCategory("Comida");
    await choose("Cuenta", "Efectivo");
    await tap("Guardar");
    await screen.findByRole("alert");
    answer = () => undefined;
    await tap("Guardar");
    await isBack(router);
    expect(sent[1]).toEqual(sent[0]);
  });
});

describe("al editar", () => {
  const edit = () => openApp(LIST, `${LIST}/${MONTHLY.id}`);

  test("trae lo que tiene, sin el tipo, y conserva su fecha", async () => {
    const router = edit();
    expect((await field("Nombre")).value).toBe("Celular");
    expect((await field("Monto")).value).toBe("300.00");
    expect((await field("Próxima fecha")).value).toBe("2026-12-22");
    expect(screen.queryByLabelText("Tipo")).toBeNull();
    await fill("Monto", "350");
    await tap("Guardar");
    await isBack(router);
    expect(sent).toEqual([
      {
        method: "PUT",
        body: expect.objectContaining({ cents: 35_000, repeatMonths: 1, nextDate: "2026-12-22" }),
      },
    ]);
  });

  test("si no se repetía y se activa, aparece hoy", async () => {
    templates = [buildTemplate()];
    const router = edit();
    await choose("Se repite", "Cada año");
    expect((await field("Próxima fecha")).value).toBe(TODAY);
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({ repeatMonths: 12, nextDate: TODAY });
  });

  test("si se registró mientras se editaba, guardar no regresa su fecha", async () => {
    const router = edit();
    await fill("Nombre", "Celular nuevo");
    templates = [{ ...MONTHLY, nextDate: "2027-01-22", cents: 32_000 }];
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({
      name: "Celular nuevo",
      cents: 32_000,
      nextDate: "2027-01-22",
    });
  });

  test("si además se cambió la fecha, avisa y enseña la nueva antes de guardar", async () => {
    const router = edit();
    fireEvent.change(await field("Próxima fecha"), { target: { value: "2026-12-28" } });
    templates = [{ ...MONTHLY, nextDate: "2027-01-22" }];
    await tap("Guardar");
    expect((await screen.findByRole("alert")).textContent).toContain("Revisa la fecha");
    expect(sent).toEqual([]);
    expect((await field("Próxima fecha")).value).toBe("2027-01-22");
    fireEvent.change(await field("Próxima fecha"), { target: { value: "2027-01-25" } });
    await tap("Guardar");
    await isBack(router);
    expect(sent[0]?.body).toMatchObject({ nextDate: "2027-01-25" });
  });

  test("lo que llega nuevo se ve sin pisar lo escrito", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22) });
    edit();
    await fill("Nombre", "Otro nombre");
    templates = [{ ...MONTHLY, cents: 99_900, name: "De otro lado" }];
    vi.setSystemTime(new Date(2026, 11, 23));
    act(() => void fireEvent(window, new Event("visibilitychange")));
    await waitFor(async () => expect((await field("Monto")).value).toBe("999.00"));
    expect((await field("Nombre")).value).toBe("Otro nombre");
  });

  test("conserva una cuenta archivada que ya usaba", async () => {
    templates = [{ ...MONTHLY, accountId: testId(103) }];
    edit();
    expect(await optionsOf("Cuenta")).toEqual(["Nómina", "Efectivo", "Vieja (archivada)"]);
    expect((await field("Cuenta")).value).toBe(testId(103));
  });

  test("un rechazo de la API se ve en su campo", async () => {
    answer = () => fail(422, "Esa cuenta está archivada.", "account_archived");
    edit();
    await fill("Monto", "1");
    await tap("Guardar");
    await screen.findByText("Esa cuenta está archivada.");
    expect((await field("Cuenta")).getAttribute("aria-invalid")).toBe("true");
  });

  test("se borra, y «Deshacer» en la lista la deja igual, con su día y su último uso", async () => {
    templates = [{ ...MONTHLY, nextDate: "2027-02-28", anchorDay: 31, lastUsedAt: 9 }];
    const router = edit();
    await tap("Borrar plantilla");
    const sheet = within(
      await screen.findByRole("dialog", {
        name: "¿Borrar «Celular»?",
        description: "Ya no aparece en Registrar. Lo que guardaste con ella se conserva.",
      }),
    );
    await userEvent.dblClick(sheet.getByRole("button", { name: "Borrar plantilla" }));
    await isBack(router);
    await screen.findByText("Se borró Celular");
    await tap("Deshacer");
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]).toEqual({ method: "DELETE", body: { id: MONTHLY.id } });
    expect(sent[1]?.body).toMatchObject({
      id: MONTHLY.id,
      name: "Celular",
      repeatMonths: 1,
      nextDate: "2027-02-28",
      restore: true,
      anchorDay: 31,
      lastUsedAt: 9,
    });
  });

  test("«Cancelar» no la borra ni sale", async () => {
    const router = edit();
    await tap("Borrar plantilla");
    await tap("Cancelar");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.pathname).toBe(`${LIST}/${MONTHLY.id}`);
    expect(sent).toEqual([]);
  });

  test("si ya no existe lo dice", async () => {
    templates = [];
    edit();
    await screen.findByText("Esta plantilla ya no existe");
  });
});
