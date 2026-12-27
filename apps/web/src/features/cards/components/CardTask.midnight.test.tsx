import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  button,
  follow,
  link,
  resumeAt,
  tap,
  tapInSheet,
  title,
  typeAmount,
  typedAmount,
} from "@/test/actions";
import { offline } from "@/test/stub-api";
import { cardLimitPath, cardPaymentPath, cardPurchasesPath } from "../card-paths.ts";
import { openCapture, openCard, openPayment } from "../test/card-page.ts";
import { buildCard, buildStatement } from "../test/card.factory.ts";
import {
  ASKS_LESS,
  BALANCED,
  CARD,
  CHECKING,
  NOON,
  OTHER_CARD,
  TODAY,
  TOMORROW,
} from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const AFTER_MIDNIGHT = new Date(`${TOMORROW}T00:05:00`);

async function openLimit(options?: Parameters<typeof openCard>[0]) {
  const opened = openCard(options);
  await follow(/Disponible de/);
  await title("¿Cuál es tu nuevo límite?");
  return opened;
}

test("un pago sin respuesta se reintenta después de medianoche con el mismo id, fecha y contenido", async () => {
  const { bodies, failNext, cardReads } = await openPayment();
  failNext(offline);
  await tap("Guardar");
  await button("Reintentar");
  resumeAt(AFTER_MIDNIGHT);
  await cardReads(3);

  await tap("Reintentar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  const [first] = bodies("movement");
  expect(first).toEqual(expect.objectContaining({ date: TODAY, cents: 433_900 }));
  expect(bodies("movement")).toEqual([first, first]);
});

test("un pago que no se ha mandado conserva lo elegido al cambiar el día, y es del día nuevo", async () => {
  const { bodies } = await openPayment();
  await typeAmount("50");
  await tap(/Efectivo/);
  await tapInSheet("¿De dónde sale?", "Nómina");
  resumeAt(AFTER_MIDNIGHT);

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $50 guardado")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    expect.objectContaining({ cents: 5_000, accountId: CHECKING, date: TOMORROW }),
  ]);
});

test("el pago no propone un monto del día anterior que no se había confirmado", async () => {
  const api = await openPayment();
  const release = api.hold("card");
  await tap("Guardar");
  await title("Azul");
  await api.router.navigate(cardPaymentPath(CARD));
  await screen.findByText("Actualizando la tarjeta");

  resumeAt(AFTER_MIDNIGHT);

  expect(await screen.findByText("Actualizando la tarjeta")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Monto" })).toBeNull();
  api.comeBack(
    buildCard({ currentStatement: { ...BALANCED, paidCents: 400_000, remainingCents: 33_900 } }),
  );
  release();
  expect(await typedAmount()).toBe("$339");
});

test("el límite tecleado se queda al cambiar el día, y aplica desde el día nuevo", async () => {
  const { bodies, requests } = await openLimit();
  await typeAmount("60000");
  resumeAt(AFTER_MIDNIGHT);

  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("limit")).toEqual([{ cents: 6_000_000 }]);
  expect(requests).toContain(`PUT /cards/${CARD}/limits/${TOMORROW}`);
});

test("si los datos del día nuevo no se pueden leer, lo tecleado se queda y se puede guardar", async () => {
  const { bodies, goDown, cardReads } = await openLimit();
  await typeAmount("600");
  goDown();
  resumeAt(AFTER_MIDNIGHT);
  await cardReads(2);

  await typeAmount("00");
  await tap("Guardar");

  await waitFor(() => expect(bodies("limit")).toEqual([{ cents: 6_000_000 }]));
});

test("lo que pide el banco se queda al cambiar el día", async () => {
  const { bodies } = await openCapture();
  await typeAmount("4339");
  resumeAt(AFTER_MIDNIGHT);

  await tap("Guardar");

  expect(await link("Ya la pagué")).toBeTruthy();
  expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: 433_900 })]);
});

test("las compras elegidas se quedan al cambiar el día", async () => {
  const { router, cardReads } = openCard({ card: buildCard({ currentStatement: ASKS_LESS }) });
  await title("Azul");
  await router.navigate(cardPurchasesPath(CARD));
  await tap(/Comida corrida/);
  resumeAt(AFTER_MIDNIGHT);

  await cardReads(2);

  expect((await button(/Comida corrida/)).getAttribute("aria-pressed")).toBe("true");
});

/** Teclea lo que pide el corte de diciembre la noche del 12 de enero; al día siguiente ya hay otro corte. */
async function captureAcrossStatements(options?: Parameters<typeof openCapture>[0]) {
  vi.setSystemTime(new Date("2027-01-12T23:55:00"));
  const api = await openCapture(options);
  await typeAmount("4339");
  api.comeBack(
    buildCard({
      currentStatement: buildStatement({ date: "2027-01-12", suggestedDueDate: "2027-01-31" }),
      nextStatement: { date: "2027-02-12", suggestedDueDate: "2027-03-03" },
    }),
  );
  resumeAt(new Date("2027-01-13T00:05:00"));
  await api.cardReads(2);
  return api;
}

test("si a medianoche hay otro corte, lo tecleado se guarda en el que se estaba comparando", async () => {
  const { requests, bodies } = await captureAcrossStatements();
  await typeAmount(".50");
  expect(screen.getByText(/en tu estado de cuenta del 12 de diciembre/)).toBeTruthy();

  await tap("Guardar");

  await title("Azul");
  expect(requests).toContain(`PUT /cards/${CARD}/statements/2026-12-12`);
  expect(bodies("capture")).toEqual([
    { today: "2027-01-13", bankCents: 433_950, dueDate: "2026-12-31", minimumCents: null },
  ]);
});

test("si a medianoche hay otro corte, el que se comparaba todavía puede ser a favor", async () => {
  const inFavor = buildCard({ currentStatement: buildStatement({ askedCents: -5_000 }) });
  await captureAcrossStatements({ card: inFavor });

  await typeAmount(".50");

  expect(await button("Es saldo a mi favor")).toBeTruthy();
});

test("guardar el corte anterior no lo deja como el vigente", async () => {
  const api = await captureAcrossStatements();
  await typeAmount(".50");
  api.goDown();

  await tap("Guardar");

  await screen.findByText(/No se pudo actualizar/);
  expect(await link("Comparar con «Azul»")).toBeTruthy();
});

test("lo tecleado para una tarjeta no pasa a otra", async () => {
  const { router } = await openLimit({ hasOtherCard: true });
  await router.navigate(cardLimitPath(OTHER_CARD));
  await title("¿Cuál es tu nuevo límite?");
  await router.navigate(cardLimitPath(CARD));
  await typeAmount("600");

  await router.navigate(cardLimitPath(OTHER_CARD));

  await waitFor(async () => expect(await typedAmount()).toBe("$0"));
});

test("mientras carga otra tarjeta no se ven los datos de la anterior", async () => {
  const { router, hold } = await openLimit({ hasOtherCard: true });
  hold("card");

  await router.navigate(cardLimitPath(OTHER_CARD));

  expect(await screen.findByText("Cargando la tarjeta")).toBeTruthy();
  expect(screen.queryByText("Hoy es de $50,000.00")).toBeNull();
});
