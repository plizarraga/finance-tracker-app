import {
  type Account,
  type AccountCheckResult,
  type Closing,
  type ClosingAccount,
  type ClosingHint,
  checkAccountSchema,
  closeMonthSchema,
  createMovementSchema,
  type Movement,
  updateMovementSchema,
} from "contract";
import { buildCard } from "@/features/cards/test/card.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildClosingAccount } from "./closing.factory.ts";

export const INCOME_CATEGORY = testId(301);

type Answers = Record<string, Partial<ClosingAccount>>;
type Options = {
  accounts: Account[];
  movements?: Movement[];
  answers?: Answers;
  /** Las pistas de cada cuenta mientras no cuadre. */
  hints?: Record<string, ClosingHint[]>;
  closings?: Pick<Closing, "month" | "closedAt">[];
  limitCents?: number | null;
};

const movedCents = ({ type, cents, accountId, toAccountId }: Movement, id: string): number => {
  if (type === "transfer" && toAccountId === id) return cents;
  if (accountId !== id) return 0;
  return type === "income" || type === "adjustment" ? cents : -cents;
};

/** El cierre de diciembre de mentira: guarda lo que se le manda y compara con los movimientos que tiene. */
export function closingApi(options: Options) {
  const { accounts, hints = {}, limitCents = 5_000_000 } = options;
  let movements = options.movements ?? [];
  let closings = options.closings ?? [];
  const answers: Answers = { ...options.answers };
  const sent: { route: string; body: unknown }[] = [];
  /** Lo siguiente que responde esa ruta, en vez de lo suyo. */
  const failures: Record<string, (() => Response | Promise<Response>) | undefined> = {};

  function take(route: string, body?: unknown) {
    sent.push({ route, body });
    const failure = failures[route];
    failures[route] = undefined;
    return failure?.();
  }

  const movementsOf = (id: string) =>
    movements.filter((one) => [one.accountId, one.toAccountId].includes(id));

  function check(account: Account): ClosingAccount {
    const row = buildClosingAccount({ accountId: account.id, ...answers[account.id] });
    const expectedCents = movements
      .filter(({ id }) => !row.pendingIds.includes(id))
      .reduce((sum, one) => sum + movedCents(one, account.id), account.openingCents);
    const limit = account.kind === "credit" ? (limitCents ?? 0) : 0;
    const bankCents = row.answeredCents === null ? null : row.answeredCents - limit;
    return {
      ...row,
      expectedCents,
      bankCents,
      differenceCents: bankCents === null ? null : bankCents - expectedCents,
    };
  }

  const closing = (): Closing => ({
    month: "2026-12",
    closedAt: closings.find(({ month }) => month === "2026-12")?.closedAt ?? null,
    accounts: accounts.filter(({ archived }) => !archived).map(check),
  });
  const setClosed = (closedAt: number | null) => {
    closings = [{ month: "2026-12", closedAt }, ...closings.filter((c) => c.month !== "2026-12")];
    return closing();
  };

  const requests = stubApi({
    ...signedInApi({
      accounts: () => accounts,
      categories: () => [
        buildCategory({ id: testId(201), name: "Comida" }),
        buildCategory({ id: INCOME_CATEGORY, name: "Rendimientos", kind: "income" }),
      ],
    }),
    "/cards/:id": () => take("card") ?? buildCard({ limitCents }),
    "/movements/totals": () => ({ totals: [] }),
    "/movements": ({ accountId = "", from = "" }) =>
      take("movements") ?? {
        movements: movementsOf(accountId).filter(({ date }) => date >= from),
        nextCursor: null,
      },
    "/closings": () => take("list") ?? { closings },
    "/closings/2026-12": () => take("month") ?? closing(),
    "PUT /closings/2026-12/accounts/:id": (
      _,
      body,
      id,
    ): AccountCheckResult | Response | Promise<Response> => {
      const { today, ...answer } = checkAccountSchema.parse(body);
      const failure = take("check", { accountId: id, ...answer });
      if (failure) return failure;
      const account = accounts.find((one) => one.id === id);
      if (!account) return fail(404);
      const known = movementsOf(id).map((one) => one.id);
      if (!answer.pendingIds.every((pendingId) => known.includes(pendingId))) {
        return fail(422, "Uno ya no está en la cuenta.", "pending_not_in_account");
      }
      const reconciledDate = answers[id]?.reconciledDate ?? null;
      answers[id] = { ...answer, answeredDate: today, reconciledDate, answerReconciled: false };
      if (check(account).differenceCents === 0) {
        answers[id] = { ...answers[id], reconciledDate: today, answerReconciled: true };
      }
      const row = check(account);
      return { account: row, hints: row.differenceCents ? (hints[id] ?? []) : [] };
    },
    "POST /closings/2026-12/close": (_, body) =>
      take("close", closeMonthSchema.parse(body)) ?? setClosed(1),
    "POST /closings/2026-12/reopen": () => take("reopen") ?? setClosed(null),
    "POST /movements": (_, body) => {
      const { restore: _r, ...movement } = createMovementSchema.parse(body) as Movement & {
        restore?: boolean;
      };
      const failure = take("create", body);
      if (failure) return failure;
      movements = [...movements.filter(({ id }) => id !== movement.id), buildMovement(movement)];
      return { movement };
    },
    "PUT /movements/:id": (_, body, id) => {
      const input = updateMovementSchema.parse(body);
      const failure = take("edit", input);
      if (failure) return failure;
      movements = movements.map((one) => (one.id === id ? { ...one, ...input } : one));
      return movements.find((one) => one.id === id);
    },
    "DELETE /movements/:id": (_, __, id) => {
      const failure = take("delete", id);
      if (failure) return failure;
      movements = movements.filter((one) => one.id !== id);
      return undefined;
    },
  });

  return {
    requests,
    failNext: (route: string, respond: () => Response | Promise<Response>) => {
      failures[route] = respond;
    },
    bodies: (route: string) =>
      sent.filter((one) => one.route === route).map(({ body }) => body as Record<string, unknown>),
  };
}
