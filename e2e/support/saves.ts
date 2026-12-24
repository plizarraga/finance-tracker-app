import type { Page, Route } from "@playwright/test";
import {
  type AccountCheck,
  type AccountCheckResult,
  type Card,
  type CardStatement,
  type Closing,
  type ClosingAccount,
  type ClosingHint,
  type StatementCapture,
  statementPendingCents,
} from "contract";
import { read } from "./api.ts";

/** Una con un nombre largo, para medir la lista con poco lugar. */
const PURCHASES = ["Café", "Súper de la semana", "Regalo de cumpleaños para toda la familia"].map(
  (name, index) => ({
    id: `00000000-0000-4000-8000-00000000010${index}`,
    date: `2026-01-1${index}`,
    name,
    cents: 12_345 * (index + 1),
  }),
);

/** El corte como quedaría al compararlo con lo que pide el banco. */
function compare(statement: CardStatement, capture: StatementCapture): CardStatement {
  const { today: _, ...captured } = capture;
  const { askedCents, paidCents } = statement;
  const pendingCents = statementPendingCents({ ...captured, askedCents, paidCents });
  const differenceCents = captured.bankCents - askedCents;
  return {
    ...statement,
    remainingCents: Math.max(0, pendingCents),
    overpaidCents: Math.max(0, 0 - pendingCents),
    captured: {
      ...captured,
      differenceCents,
      candidates: differenceCents < 0 ? PURCHASES : [],
      suggestedIds: [],
    },
  };
}

/** La tarjeta recuerda el corte comparado mientras dure la página. */
async function simulateStatement(page: Page) {
  let capture: StatementCapture | undefined;
  const show = (card: Card): Card =>
    capture && card.currentStatement
      ? { ...card, currentStatement: compare(card.currentStatement, capture) }
      : card;

  await page.route(/\/api\/v1\/cards\/[\da-f-]+(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: show((await response.json()) as Card) });
  });
  await page.route(/\/api\/v1\/cards\/[\da-f-]+\/statements\/[\d-]+$/, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const [, id] = /\/cards\/([\da-f-]+)\//.exec(route.request().url()) ?? [];
    capture = route.request().postDataJSON() as StatementCapture;
    const card = await read<Card>(page, `/cards/${id}?today=${capture.today}`);
    await route.fulfill({ json: show(card).currentStatement });
  });
}

/**
 * El cierre recuerda lo que se contesta mientras dure la página, y propone esas pistas. Solo para cuentas que no son de
 * crédito: ahí lo que se contesta no es el saldo.
 */
export async function simulateAnswers(page: Page, hints: ClosingHint[] = []) {
  const answers = new Map<string, AccountCheck>();
  const show = (row: ClosingAccount): ClosingAccount => {
    const answer = answers.get(row.accountId);
    if (!answer) return row;
    const { today, answeredCents, pendingIds } = answer;
    const differenceCents = answeredCents - row.expectedCents;
    return {
      ...row,
      answeredCents,
      answeredDate: today,
      pendingIds,
      answerReconciled: differenceCents === 0,
      bankCents: answeredCents,
      differenceCents,
    };
  };

  await page.route(/\/api\/v1\/closings\/\d{4}-\d\d$/, async (route) => {
    const response = await route.fetch();
    const closing = (await response.json()) as Closing;
    await route.fulfill({ response, json: { ...closing, accounts: closing.accounts.map(show) } });
  });
  await page.route(/\/api\/v1\/closings\/\d{4}-\d\d\/accounts\/[\da-f-]+$/, async (route) => {
    const [, month, id = ""] =
      /\/closings\/([\d-]+)\/accounts\/([\da-f-]+)$/.exec(route.request().url()) ?? [];
    answers.set(id, route.request().postDataJSON() as AccountCheck);
    const { accounts } = await read<Closing>(page, `/closings/${month}`);
    const account = accounts.find(({ accountId }) => accountId === id);
    if (!account) throw new Error(`El cierre de ${month} no tiene la cuenta ${id}`);
    await route.fulfill({ json: { account: show(account), hints } satisfies AccountCheckResult });
  });
}

const acceptMovement = (route: Route) =>
  route.request().method() === "POST"
    ? route.fulfill({ status: 201, json: route.request().postDataJSON() })
    : route.fallback();

/**
 * Lo que guardan las pantallas de `screens.ts` al abrirse se contesta aquí, sin llegar a la base: la API no puede borrar
 * un corte comparado ni una respuesta del cierre. Cualquier otra escritura se corta, para que se note.
 */
export async function simulateSaves(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.abort(),
  );
  await page.route("**/api/v1/movements", acceptMovement);
  await simulateStatement(page);
  await simulateAnswers(page);
}
