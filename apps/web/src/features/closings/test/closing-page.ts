import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ClosingAccount } from "contract";
import { vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { testId } from "@/test/test-id";

/** El día en que se hace el cierre de diciembre. */
export const TODAY = "2027-01-01";
export const PAGE = "/cuentas/cierre/2026-12";
export const pageOf = (accountId: string) => `${PAGE}?cuenta=${accountId}`;

export const NOMINA = buildAccount({ id: testId(101), name: "Nómina", openingCents: 1_000_000 });
export const CASH = buildAccount({
  id: testId(102),
  name: "Efectivo",
  kind: "cash",
  openingCents: 50_000,
});
export const CARD = buildAccount({ id: testId(103), name: "Azul", kind: "credit" });

const FOOD = testId(201);
/** Dos gastos de Nómina en diciembre. */
export const LUNCH = buildMovement({
  id: testId(1),
  name: "Comida corrida",
  cents: 9_050,
  categoryId: FOOD,
});
export const TAXI = buildMovement({
  id: testId(2),
  name: "Taxi",
  cents: 18_000,
  date: "2026-12-12",
  categoryId: FOOD,
});

/** El 1 de enero, en la computadora: el monto se escribe en un campo. */
export function startClosingDay() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00`) });
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
/** El monto se escribe con el teclado de la app. */
export const onPhone = () => vi.stubGlobal("matchMedia", undefined);
export function endClosingDay() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
}

export const button = (name: string | RegExp) => screen.findByRole("button", { name });

/** Espera a que el botón se pueda usar: mientras se vuelve a comprobar, no. */
export async function tap(name: string | RegExp) {
  const enabled = await waitFor(() => {
    const found = screen.getByRole<HTMLButtonElement>("button", { name });
    if (found.disabled) throw new Error(`El botón «${name}» sigue deshabilitado`);
    return found;
  });
  await userEvent.click(enabled);
}

export async function answer(question: string, text: string) {
  const field = await screen.findByRole("textbox", { name: question });
  await userEvent.clear(field);
  await userEvent.type(field, `${text}{Enter}`);
}

/** Lo guardado de una cuenta que respondió y no cuadró. */
export const answered = (answeredCents: number, answeredDate = TODAY): Partial<ClosingAccount> => ({
  answeredCents,
  answeredDate,
});
/** Lo guardado de una cuenta que cuadró al responder. */
export const reconciled = (answeredCents: number, date = TODAY): Partial<ClosingAccount> => ({
  ...answered(answeredCents, date),
  reconciledDate: date,
  answerReconciled: true,
});
