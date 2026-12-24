import { screen, waitForElementToBeRemoved } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, link, tap, title, typeAmount, typedAmount } from "@/test/actions";
import { openCapture, openMissingPurchase, openPayment } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { BALANCED, NOON, PAGE, PAID } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const PAID_CARD = buildCard({ currentStatement: PAID });

test("al pagar no se ofrece pagar otra vez hasta que se recarga", async () => {
  const api = await openPayment();
  api.hold("card");

  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect((await button("Ya la pagué")).disabled).toBe(true);
  expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
});

test("con la recarga dice que ya se pagó", async () => {
  const api = await openPayment();
  const release = api.hold("card");
  await tap("Guardar");
  await title("Azul");
  api.comeBack(PAID_CARD);

  release();

  expect(await screen.findByText("Ya pagaste el corte del 12 de diciembre")).toBeTruthy();
});

test("si la recarga falla lo dice y no ofrece pagar", async () => {
  const api = await openPayment();
  api.goDown();

  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("No se pudo actualizar");
  expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
});

test("la recarga que falló se puede reintentar", async () => {
  const api = await openPayment();
  api.goDown();
  await tap("Guardar");
  await screen.findByText(/No se pudo actualizar/);
  api.comeBack(PAID_CARD);

  await tap("Reintentar");

  expect(await screen.findByText("Ya pagaste el corte del 12 de diciembre")).toBeTruthy();
  expect(screen.queryByText(/No se pudo actualizar/)).toBeNull();
});

test("salir con el pago a medias tampoco lo ofrece, aunque la tarjeta ya se haya releído", async () => {
  const api = await openPayment();
  api.hold("movement");
  await tap("Guardar");

  await tap("Cerrar");
  await title("Azul");
  await api.cardReads(3);

  expect((await button("Ya la pagué")).disabled).toBe(true);
  expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
});

test("cuando termina el pago que quedó a medias, dice que ya se pagó", async () => {
  const api = await openPayment();
  const release = api.hold("movement");
  await tap("Guardar");
  await tap("Cerrar");
  await title("Azul");
  api.comeBack(PAID_CARD);

  release();

  expect(await screen.findByText("Ya pagaste el corte del 12 de diciembre")).toBeTruthy();
});

/** Paga, falla la recarga y vuelve a abrir el pago, con otro error que el de la tarjeta. */
async function openStalePayment() {
  const api = await openPayment();
  api.goDown();
  await tap("Guardar");
  const onCard = await screen.findByText(/No se pudo actualizar/);
  await api.router.navigate(`${PAGE}/pago`);
  await waitForElementToBeRemoved(onCard);
  return api;
}

test("la pantalla de pago no propone un monto viejo", async () => {
  await openStalePayment();

  expect(await button("Reintentar")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Monto" })).toBeNull();
});

test("la pantalla de pago propone el monto nuevo con la recarga", async () => {
  const api = await openStalePayment();
  api.comeBack(
    buildCard({ currentStatement: { ...BALANCED, paidCents: 400_000, remainingCents: 33_900 } }),
  );

  await tap("Reintentar");

  expect(await typedAmount()).toBe("$339");
});

test("agregar la que falta tampoco se ofrece dos veces por la misma diferencia", async () => {
  const api = await openMissingPurchase();
  api.goDown();

  await tap("Guardar");

  expect(await screen.findByText(/No se pudo actualizar/)).toBeTruthy();
  expect((await button("Registrar la que falta")).disabled).toBe(true);
});

test("al comparar, lo que falta sale de la respuesta aunque la recarga falle", async () => {
  const api = await openCapture();
  await typeAmount("4339");
  api.goDown();

  await tap("Guardar");

  expect(await screen.findByText(/No se pudo actualizar/)).toBeTruthy();
  expect(screen.getAllByText("$4,339.00")).not.toHaveLength(0);
  expect((await button("Ya la pagué")).disabled).toBe(true);
});

test("lo comparado se puede pagar cuando la recarga lo confirma", async () => {
  const api = await openCapture();
  await typeAmount("4339");
  api.goDown();
  await tap("Guardar");
  await screen.findByText(/No se pudo actualizar/);
  api.comeBack();

  await tap("Reintentar");

  expect(await link("Ya la pagué")).toBeTruthy();
});
