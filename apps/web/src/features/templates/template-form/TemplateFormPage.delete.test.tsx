import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { tap, title } from "@/test/actions";
import { NOON, PHONE } from "../test/december-templates.ts";
import { openEdit } from "../test/template-form.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Se repite el 31, que febrero no tiene, y ya se ha usado. */
const USED = {
  ...PHONE,
  repeatMonths: 1,
  nextDate: "2027-02-28",
  anchorDay: 31,
  lastUsedAt: 9,
};

/** «Borrar plantilla» dentro de su confirmación. */
async function confirmation() {
  await tap("Borrar plantilla");
  const sheet = await screen.findByRole("dialog", {
    name: "¿Borrar «Celular»?",
    description: "Ya no aparece en Registrar. Lo que guardaste con ella se conserva.",
  });
  return within(sheet).getByRole("button", { name: "Borrar plantilla" });
}

test("se borra una sola vez aunque se toque dos, y vuelve a la lista", async () => {
  const { router, bodies } = openEdit(USED);

  await userEvent.dblClick(await confirmation());

  expect(await screen.findByText("Se borró «Celular»")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/registrar/plantillas");
  expect(bodies("remove")).toEqual([{ id: USED.id }]);
});

test("«Deshacer» en la lista la deja igual, con su día y su último uso", async () => {
  const { bodies } = openEdit(USED);
  await userEvent.click(await confirmation());
  await title("Plantillas");

  await tap("Deshacer");

  await waitFor(() =>
    expect(bodies("create")).toEqual([
      {
        id: USED.id,
        restore: true,
        type: "expense",
        name: "Celular",
        cents: 30_000,
        accountId: USED.accountId,
        categoryId: USED.categoryId,
        note: "",
        pinned: false,
        repeatMonths: 1,
        nextDate: "2027-02-28",
        anchorDay: 31,
        lastUsedAt: 9,
      },
    ]),
  );
});

test("«Cancelar» no la borra ni sale", async () => {
  const { router, bodies } = openEdit(USED);
  await tap("Borrar plantilla");

  await tap("Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(router.state.location.pathname).toBe(`/registrar/plantillas/${USED.id}`);
  expect(bodies("remove")).toEqual([]);
});
