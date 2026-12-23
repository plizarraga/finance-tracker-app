import {
  type Account,
  addDays,
  type ClosingHint,
  type Movement,
  monthEnd,
  normalizeText,
} from "contract";
import type { HintMovement, IncomeMovement } from "./closings.repository.ts";

/** Dos cargos iguales más separados que esto se toman como distintos. */
const DUPLICATE_DAYS = 3;
/** Con menos rendimientos anteriores no se puede decir qué es normal. */
const MIN_YIELDS = 3;
/** Lo normal sale solo de los últimos. */
const USUAL_YIELDS = 6;
const MAX_HINTS_PER_KIND = 5;

type Difference = {
  account: Account;
  month: string;
  today: string;
  /** Banco − app; no es cero. */
  differenceCents: number;
  pendingIds: string[];
  own: HintMovement[];
  elsewhere: HintMovement[];
  /** Los ingresos recientes de la cuenta, del más reciente al más viejo. */
  incomes: IncomeMovement[];
};

/** Qué puede explicar la diferencia, de lo más a lo menos probable. Solo propone. */
export function closingHints(difference: Difference): ClosingHint[] {
  const { account, differenceCents, pendingIds, own, elsewhere } = difference;
  // Quitar cualquiera de estos deja la cuenta cuadrada.
  const matching = own.filter((m) => effectOn(account.id, m) === -differenceCents);
  const removable = matching.filter((m) => m.isRecent && !pendingIds.includes(m.id));
  // Volver a contar cualquiera de estos también.
  const appeared = own.filter(
    (m) => pendingIds.includes(m.id) && effectOn(account.id, m) === differenceCents,
  );
  return [
    ...appeared.slice(0, MAX_HINTS_PER_KIND).map((movement): ClosingHint => ({
      kind: "appeared",
      movements: [toMovement(movement)],
      action: { type: "unmark_pending", movementId: movement.id },
    })),
    ...duplicates(removable, matching),
    ...elsewhere.map((movement): ClosingHint => ({
      kind: "other_account",
      movements: [toMovement(movement)],
      action: {
        type: "move",
        movementId: movement.id,
        field: movement.type === "transfer" && differenceCents > 0 ? "toAccountId" : "accountId",
        accountId: account.id,
      },
    })),
    ...removable.slice(0, MAX_HINTS_PER_KIND).map((movement): ClosingHint => ({
      kind: "in_transit",
      movements: [toMovement(movement)],
      action: { type: "mark_pending", movementId: movement.id },
    })),
    ...(account.earnsYield && differenceCents > 0 ? [yieldHint(difference)] : []),
  ];
}

const effectOn = (accountId: string, { type, cents, toAccountId }: Movement) =>
  toAccountId === accountId || type === "income" || type === "adjustment" ? cents : -cents;

const toMovement = ({ isRecent: _recent, isEditable: _editable, ...movement }: HintMovement) =>
  movement;

/** Una pista por pareja: se sugiere quitar el que se registró después. */
function duplicates(removable: HintMovement[], matching: HintMovement[]): ClosingHint[] {
  const paired = new Set<string>();
  const hints: ClosingHint[] = [];
  const newestFirst = removable
    .filter((m) => m.isEditable)
    .toSorted((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  for (const movement of newestFirst) {
    if (paired.has(movement.id)) continue;
    const twin = matching.find(
      (m) =>
        m.id !== movement.id &&
        !paired.has(m.id) &&
        m.date >= addDays(movement.date, -DUPLICATE_DAYS) &&
        m.date <= addDays(movement.date, DUPLICATE_DAYS),
    );
    if (!twin) continue;
    paired.add(movement.id).add(twin.id);
    hints.push({
      kind: "duplicate",
      movements: [toMovement(twin), toMovement(movement)],
      action: { type: "delete", movementId: movement.id },
    });
  }
  return hints.slice(0, MAX_HINTS_PER_KIND);
}

/** Nada en la base marca los rendimientos: lo dicen su nombre, su nota o su categoría. */
const isYield = ({ name, note, categoryName }: IncomeMovement) =>
  /\b(rendimientos?|interes(es)?)\b/.test(normalizeText(`${name} ${note} ${categoryName ?? ""}`));

function yieldHint({ account, month, today, differenceCents, incomes }: Difference): ClosingHint {
  const yields = incomes.filter(isYield).slice(0, USUAL_YIELDS);
  const [last] = yields;
  const usualCents = yields.length < MIN_YIELDS ? null : median(yields.map(({ cents }) => cents));
  // Es del mes que se cierra; si no ha terminado, de hoy. Nunca antes de que exista la cuenta.
  const date = [monthEnd(month), today].toSorted()[0] ?? today;
  const { categoryArchived, categoryName: _name, ...lastYield } = last ?? { categoryArchived: 0 };
  return {
    kind: "yield",
    movements: last ? [lastYield as Movement] : [],
    action: {
      type: "create_income",
      cents: differenceCents,
      accountId: account.id,
      categoryId: last && !categoryArchived ? last.categoryId : null,
      name: last?.name || "Rendimiento",
      date: date < account.openingDate ? account.openingDate : date,
    },
    usualCents,
    unusual:
      usualCents !== null && (differenceCents > usualCents * 2 || differenceCents < usualCents / 2),
  };
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return Math.round(((sorted[Math.floor(middle)] ?? 0) + (sorted[Math.ceil(middle)] ?? 0)) / 2);
}
