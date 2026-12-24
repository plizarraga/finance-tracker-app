import type { Account, ClosingHint, Movement } from "contract";
import { describeMovement, type Names } from "@/features/movements/utils/describe-movement";
import { fullDate, shortDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";

type MoveField = Extract<ClosingHint, { kind: "other_account" }>["action"]["field"];
export type HintQuestion = { title: string; detail: string | undefined; confirm: string };
type Context = { account: Pick<Account, "name">; names: Names; today: string };

/** Dos comprobaciones de la misma cuenta traen la misma pista: descartarla vale para las dos. */
const hintId = ({ kind, action }: ClosingHint): string =>
  `${kind}:${"movementId" in action ? action.movementId : action.cents}`;

/** La primera que no se ha descartado. */
export function nextHint(
  hints: ClosingHint[],
  discarded: string[],
  account: Pick<Account, "kind">,
): { id: string; hint: ClosingHint } | undefined {
  return hints
    .filter(({ kind }) => kind !== "in_transit" || account.kind !== "cash")
    .map((hint) => ({ id: hintId(hint), hint }))
    .find(({ id }) => !discarded.includes(id));
}

/** Lo que se pregunta de una pista. Nada se hace hasta tocar `confirm`. */
export function hintQuestion(hint: ClosingHint, { account, names, today }: Context): HintQuestion {
  const title = (movement: Movement) => `«${describeMovement(movement, names).title}»`;
  const accountName = `«${account.name}»`;
  const about = (movement: Movement) =>
    `Es de ${formatMoney(movement.cents)}, del ${fullDate(movement.date, today)}`;

  if (hint.kind === "yield") {
    const usual =
      hint.usualCents === null ? undefined : `Suele dar ${formatMoney(hint.usualCents)}`;
    return {
      title: `¿${accountName} te dio un rendimiento?`,
      detail:
        usual &&
        usual + (hint.unusual ? ": revisa que no falte algo más antes de registrarlo." : "."),
      confirm: `Registrar rendimiento de ${formatMoney(hint.action.cents)}`,
    };
  }

  const [first, second] = hint.movements as [Movement, Movement | undefined];
  switch (hint.kind) {
    case "appeared":
      return {
        title: `¿${title(first)} ya aparece en ${accountName}?`,
        detail: `${about(first)}. Lo apartaste porque el banco aún no lo mostraba.`,
        confirm: "Sí, ya aparece",
      };
    case "duplicate": {
      const extra = second ?? first;
      const isSameDay = first.date === extra.date;
      const days = isSameDay
        ? ` del ${fullDate(first.date, today)}`
        : `: del ${fullDate(first.date, today)} y del ${fullDate(extra.date, today)}`;
      return {
        title: `¿Registraste dos veces ${title(extra)}?`,
        detail: `Hay dos de ${formatMoney(extra.cents)}${days}.`,
        confirm: isSameDay ? "Sí, borrar uno" : `Sí, borrar el del ${shortDate(extra.date)}`,
      };
    }
    case "other_account": {
      const current = names.get(first[hint.action.field] ?? "");
      return {
        title: moveQuestion(first, title(first), hint.action.field, accountName),
        detail: `${about(first)}, y está en ${current ? `«${current}»` : "otra cuenta"}.`,
        confirm: `Sí, cambiar a ${accountName}`,
      };
    }
    case "in_transit":
      return {
        title: `¿${title(first)} aún no aparece en ${accountName}?`,
        detail: `${about(first)}. Si es así, no hay nada que corregir.`,
        confirm: "Aún no aparece",
      };
  }
}

function moveQuestion({ type }: Movement, title: string, field: MoveField, account: string) {
  if (type === "transfer") {
    return `¿${title} ${field === "accountId" ? "salió de" : "llegó a"} ${account}?`;
  }
  return type === "income" ? `¿${title} entró a ${account}?` : `¿Pagaste ${title} con ${account}?`;
}
