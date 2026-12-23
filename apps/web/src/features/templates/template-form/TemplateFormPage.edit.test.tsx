import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, resumeAt, tap, title } from "@/test/actions";
import { choose, field, fill, optionsOf, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { openApp } from "@/test/open-app";
import { ARCHIVED_ACCOUNT, NOON, PHONE, TODAY } from "../test/december-templates.ts";
import { templateApi } from "../test/template-api.ts";
import { openEdit, setNextDate } from "../test/template-form.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const MONTHLY = { ...PHONE, repeatMonths: 1, nextDate: "2026-12-28", anchorDay: 28 };
/** Como queda después de registrarla. */
const RECORDED = { ...MONTHLY, nextDate: "2027-01-28" };

test("trae lo que tiene, sin el tipo", async () => {
  openEdit(MONTHLY);

  expect([await valueOf("Nombre"), await valueOf("Monto"), await valueOf("Próxima fecha")]).toEqual(
    ["Celular", "300.00", "2026-12-28"],
  );
  expect(screen.queryByLabelText("Tipo")).toBeNull();
});

test("cambiar el monto conserva su fecha", async () => {
  const { bodies } = openEdit(MONTHLY);
  await fill("Monto", "350");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("update")).toEqual([
    expect.objectContaining({ cents: 35_000, repeatMonths: 1, nextDate: "2026-12-28" }),
  ]);
});

test("si no se repetía y se activa, aparece hoy y así se guarda", async () => {
  const { bodies } = openEdit(PHONE);
  await choose("Se repite", "Cada año");
  const date = await valueOf("Próxima fecha");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(date).toBe(TODAY);
  expect(bodies("update")).toEqual([
    expect.objectContaining({ repeatMonths: 12, nextDate: TODAY }),
  ]);
});

test("si se registró mientras se editaba, guardar no regresa su fecha", async () => {
  const { bodies, changeTemplates } = openEdit(MONTHLY);
  await fill("Nombre", "Celular nuevo");
  changeTemplates([{ ...RECORDED, cents: 32_000 }]);

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("update")).toEqual([
    expect.objectContaining({ name: "Celular nuevo", cents: 32_000, nextDate: "2027-01-28" }),
  ]);
});

test("si se registró mientras se cambiaba cada cuánto se repite, guardar no regresa su fecha", async () => {
  const { bodies, changeTemplates } = openEdit(MONTHLY);
  await choose("Se repite", "Cada 6 meses");
  changeTemplates([RECORDED]);

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("update")).toEqual([
    expect.objectContaining({ repeatMonths: 6, nextDate: RECORDED.nextDate }),
  ]);
});

test("si además se cambió la fecha, avisa y enseña la nueva antes de guardar", async () => {
  const { bodies, changeTemplates } = openEdit(MONTHLY);
  await setNextDate("2026-12-30");
  changeTemplates([RECORDED]);

  await tap("Guardar");

  expect((await screen.findByRole("alert")).textContent).toContain("Revisa la fecha");
  expect(await valueOf("Próxima fecha")).toBe("2027-01-28");
  expect(bodies("update")).toEqual([]);
});

test("la fecha que se revisa después del aviso sí se guarda", async () => {
  const { bodies, changeTemplates } = openEdit(MONTHLY);
  await setNextDate("2026-12-30");
  changeTemplates([RECORDED]);
  await tap("Guardar");
  await screen.findByRole("alert");
  await setNextDate("2027-01-30");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("update")).toEqual([expect.objectContaining({ nextDate: "2027-01-30" })]);
});

test("lo que llega nuevo se ve sin pisar lo escrito", async () => {
  const { changeTemplates } = openEdit(MONTHLY);
  await fill("Nombre", "Otro nombre");
  changeTemplates([{ ...MONTHLY, cents: 99_900, name: "De otro lado" }]);

  resumeAt(new Date("2026-12-23T08:00:00"));

  await waitFor(async () => expect(await valueOf("Monto")).toBe("999.00"));
  expect(await valueOf("Nombre")).toBe("Otro nombre");
});

test("conserva una cuenta archivada que ya usaba", async () => {
  openEdit({ ...MONTHLY, accountId: ARCHIVED_ACCOUNT });

  expect(await optionsOf("Cuenta")).toEqual(["Nómina", "Efectivo", "Vieja (archivada)"]);
  expect(await valueOf("Cuenta")).toBe(ARCHIVED_ACCOUNT);
});

test("un rechazo de la API se ve en su campo", async () => {
  const { answerNext } = openEdit(MONTHLY);
  await fill("Monto", "1");
  answerNext("update", () => fail(422, "Esa cuenta está archivada.", "account_archived"));

  await tap("Guardar");

  expect(await screen.findByText("Esa cuenta está archivada.")).toBeTruthy();
  expect(alerts()).toEqual(["Esa cuenta está archivada."]);
  expect((await field("Cuenta")).getAttribute("aria-invalid")).toBe("true");
});

test("si ya no existe lo dice", async () => {
  templateApi();
  openApp(`/registrar/plantillas/${MONTHLY.id}`);

  expect(await screen.findByText("Esta plantilla ya no existe")).toBeTruthy();
});
