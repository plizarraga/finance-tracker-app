import {
  addDays,
  AVERAGE_MONTHS,
  HABITUAL_MONTHS,
  listMovementsSchema,
  longDate,
  monthLabel,
  monthSchema,
  type MovementFilters,
  type MovementTotal,
  MOVEMENT_TYPES,
  sortTemplates,
  type Template,
  TOTAL_GROUPS,
  toPesos,
} from "contract";
import { z } from "zod";
import { findAccounts } from "../accounts/accounts.repository.ts";
import { getCard } from "../cards/cards.service.ts";
import { findCategories } from "../categories/categories.repository.ts";
import { compareAccount } from "../closings/closings.service.ts";
import { findMovements, sumMovements } from "../movements/movements.repository.ts";
import { findTemplates } from "../templates/templates.repository.ts";
import { balanceField, dateField, idField } from "./fields.ts";
import { viewHint } from "./hint-views.ts";
import { MONTH_END_DAYS, LISTED, readMonthSummary } from "./month-summary.ts";
import { defineTool, type ToolContext } from "./tool.ts";
import { readUpcomingMonth } from "./upcoming-month.ts";
import { findCardsToPay, findMonthToClose, viewCardToPay } from "./upcoming.ts";
import {
  type Catalog,
  inList,
  inWords,
  nameIn,
  readCatalog,
  viewMovement,
  viewTemplate,
} from "./views.ts";

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}.`;

const listAccounts = defineTool({
  name: "list_accounts",
  title: "Listar cuentas",
  description:
    "Las cuentas de la persona con su id, tipo y saldo. Incluye las archivadas, marcadas: en ellas no se registra.",
  effect: "read",
  input: z.strictObject({}),
  run: async ({ db, assistant }) => {
    const accounts = await findAccounts(db, assistant.userId);
    return {
      summary: counted(accounts.length, "cuenta", "cuentas"),
      accounts: accounts.map(({ id, name, kind, archived, openingDate, balanceCents }) => ({
        id,
        name,
        kind,
        archived,
        opening_date: openingDate,
        balance: toPesos(balanceCents),
      })),
    };
  },
});

const getBalances = defineTool({
  name: "get_balances",
  title: "Ver saldos",
  description:
    "El saldo de hoy de cada cuenta no archivada y el total. En una tarjeta, el saldo negativo es lo que se debe; trae también lo que se debe y el crédito disponible.",
  effect: "read",
  input: z.strictObject({}),
  run: async (context) => {
    const { db, assistant } = context;
    const accounts = (await findAccounts(db, assistant.userId)).filter((a) => !a.archived);
    const totalCents = accounts.reduce((total, { balanceCents }) => total + balanceCents, 0);
    return {
      summary: `En total hay ${inWords(totalCents)}, ya restado lo que se debe.`,
      total: toPesos(totalCents),
      accounts: await Promise.all(
        accounts.map(async ({ id, name, kind, balanceCents }) => ({
          id,
          name,
          kind,
          balance: toPesos(balanceCents),
          ...(kind === "credit" && (await creditOf(context, id))),
        })),
      ),
    };
  },
});

/** Sin límite capturado no se sabe cuánto queda disponible. */
async function creditOf({ db, assistant, today }: ToolContext, accountId: string) {
  const { owedCents, availableCents } = await getCard(db, assistant.userId, accountId, today);
  return {
    owed: toPesos(owedCents),
    available_credit: availableCents === null ? null : toPesos(availableCents),
  };
}

const listCategories = defineTool({
  name: "list_categories",
  title: "Listar categorías",
  description:
    "Las categorías con su id. `kind` dice si es de gastos o de ingresos. Incluye las archivadas, marcadas: ya no se usan al registrar.",
  effect: "read",
  input: z.strictObject({}),
  run: async ({ db, assistant }) => {
    const categories = await findCategories(db, assistant.userId);
    return { summary: counted(categories.length, "categoría", "categorías"), categories };
  },
});

const listTemplates = defineTool({
  name: "list_templates",
  title: "Listar plantillas",
  description:
    "Las plantillas con su id: lo que la persona registra seguido. Una con `next_date` se repite. Una con `amount` nulo pide el monto cada vez.",
  effect: "read",
  input: z.strictObject({}),
  run: async ({ db, assistant, today }) => {
    const [templates, catalog] = await Promise.all([
      findTemplates(db, assistant.userId),
      readCatalog(db, assistant.userId),
    ]);
    return {
      summary: counted(templates.length, "plantilla", "plantillas"),
      templates: sortTemplates(templates, today).map((t) => viewTemplate(catalog, t)),
    };
  },
});

/** Los mismos filtros para buscar y para sumar. */
const filterFields = {
  text: listMovementsSchema.shape.q.describe(
    "Palabras del nombre, la nota, el tipo, la categoría o la cuenta. Deben aparecer todas.",
  ),
  from: dateField.optional().describe("Desde este día «YYYY-MM-DD», incluido."),
  to: dateField.optional().describe("Hasta este día «YYYY-MM-DD», incluido."),
  account_id: idField("Una cuenta, como origen o como destino.").optional(),
  category_id: idField("Una categoría.").optional(),
  type: z.enum(MOVEMENT_TYPES).optional().describe("Un solo tipo de movimiento."),
};
type FilterInput = z.output<z.ZodObject<typeof filterFields>>;

const toFilters = ({ text, account_id, category_id, ...same }: FilterInput): MovementFilters => ({
  ...same,
  q: text,
  accountId: account_id,
  categoryId: category_id,
});

const searchMovements = defineTool({
  name: "search_movements",
  title: "Buscar movimientos",
  description:
    "Busca movimientos por texto, fechas, cuenta, categoría y tipo, del más reciente al más viejo. Para saber cuánto suman usa sum_movements, no los sumes tú. Si `next_cursor` no es nulo, hay más.",
  effect: "read",
  input: z.strictObject({
    ...filterFields,
    limit: z.int().min(1).max(100).default(25).describe("Cuántos por página."),
    cursor: listMovementsSchema.shape.cursor.describe("El `next_cursor` de la página anterior."),
  }),
  run: async ({ db, assistant }, { limit, cursor, ...filters }) => {
    const [{ movements, nextCursor }, catalog] = await Promise.all([
      findMovements(db, assistant.userId, { ...toFilters(filters), limit, cursor }),
      readCatalog(db, assistant.userId),
    ]);
    return {
      summary: counted(movements.length, "movimiento", "movimientos"),
      movements: movements.map((movement) => viewMovement(catalog, movement.id, movement)),
      next_cursor: nextCursor,
    };
  },
});

const sumMovementsTool = defineTool({
  name: "sum_movements",
  title: "Sumar movimientos",
  description:
    "Suma, cuenta y promedia los movimientos con los mismos filtros de search_movements. Cada tipo va aparte: gastos, ingresos, transferencias y ajustes no se mezclan.",
  effect: "read",
  input: z.strictObject({
    ...filterFields,
    group_by: z
      .enum(TOTAL_GROUPS)
      .default("none")
      .describe("Separa la suma por mes, por categoría o por cuenta de origen."),
  }),
  run: async ({ db, assistant }, { group_by, ...filters }) => {
    const [totals, catalog] = await Promise.all([
      sumMovements(db, assistant.userId, { ...toFilters(filters), groupBy: group_by }),
      readCatalog(db, assistant.userId),
    ]);
    const count = totals.reduce((sum, total) => sum + total.count, 0);
    return {
      summary: counted(count, "movimiento sumado", "movimientos sumados"),
      totals: totals.map((total) => ({
        type: total.type,
        ...viewGroup[group_by](catalog, total),
        amount: toPesos(total.cents),
        count: total.count,
        average: toPesos(total.averageCents),
      })),
    };
  },
});

const viewGroup: Record<
  (typeof TOTAL_GROUPS)[number],
  (catalog: Catalog, total: MovementTotal) => object
> = {
  none: () => ({}),
  month: (_catalog, { key }) => ({ month: key }),
  category: ({ categories }, { key }) => ({ category_id: key, category: nameIn(categories, key) }),
  account: ({ accounts }, { key, toAccountId }) => ({
    account_id: key,
    account: nameIn(accounts, key),
    ...(toAccountId && { to_account_id: toAccountId, to_account: nameIn(accounts, toAccountId) }),
  }),
};

/** Lo que se dice de un mes que no ha terminado, después de su nombre. */
function progressInWords(month: string, today: string) {
  const current = today.slice(0, 7);
  if (month > current) return " todavía no empieza";
  return month === current ? ", sin terminar" : "";
}

/** Cuántas categorías que faltan se nombran en la frase; las demás solo se cuentan. */
const NAMED = 3;

type MonthSummary = Awaited<ReturnType<typeof readMonthSummary>>;

/** «Todavía no aparece» mientras el mes no termina: aún puede llegar, y no se busca otra explicación. */
function missingInWords(
  missing: MonthSummary["missing"],
  { month, inProgress }: { month: string; inProgress: boolean },
) {
  if (missing.length === 0) return "";
  const named = missing.slice(0, NAMED).map(({ name, lastDate, lastCents, mayBeEarly }) => {
    const early =
      mayBeEarly && !inProgress
        ? `; puede ser el de ${monthLabel(month).toLowerCase()}, adelantado`
        : "";
    return `«${name}» (último gasto: ${inWords(lastCents)} el ${longDate(lastDate)}${early})`;
  });
  const rest = missing.length - named.length;
  const list = inList.format(rest > 0 ? [...named, `${rest} más`] : named);
  const what =
    missing.length === 1
      ? "aparece 1 categoría habitual"
      : `aparecen ${missing.length} categorías habituales`;
  return ` ${inProgress ? "Todavía no" : "No"} ${what}: ${list}.`;
}

const getMonthSummary = defineTool({
  name: "get_month_summary",
  title: "Resumen de un mes",
  description: `Cuánto entró, cuánto se gastó y en qué categorías durante un mes, si ya se cerró y con qué compararlo. Las transferencias y los ajustes no cuentan como gasto ni como ingreso.
- net: el balance del mes, ingresos menos gastos. Llámalo «balance», nunca «neto», «saldo» ni «te sobró».
- expense_count e income_count: cuántos gastos y cuántos ingresos hubo en todo el mes. No los sumes tú por categoría.
- in_progress: es el mes de hoy y todavía no termina. No lo compares como si estuviera completo con el promedio, que es de meses completos.
- monthly_averages y monthly_average: lo que se gastó o entró al mes, en promedio, en los \`months\` meses anteriores (${AVERAGE_MONTHS} cuando mucho). Nulo si no hay meses anteriores.
- largest_expenses y largest_income: los ${LISTED} más grandes del mes.
- missing_habitual_categories: hasta ${LISTED} categorías sin gasto en el mes y con gasto en al menos ${HABITUAL_MONTHS} de los ${AVERAGE_MONTHS} meses anteriores, con su último gasto antes del mes. Puede que el gasto cayera en otro mes, que falte registrarlo o que ya no se haga; si last_expense es de los últimos ${MONTH_END_DAYS} días del mes anterior, puede ser el de este mes, adelantado. Si in_progress, solo significa que todavía no aparece. Una con \`archived\` ya no recibe gastos nuevos.
- Un mes posterior al de hoy todavía no empieza: no trae promedios ni categorías que faltan.`,
  effect: "read",
  input: z.strictObject({
    month: monthSchema.optional().describe("Mes «YYYY-MM». Si falta, el mes en curso."),
  }),
  run: async ({ db, assistant, today }, { month = today.slice(0, 7) }) => {
    const inProgress = month === today.slice(0, 7);
    const started = month <= today.slice(0, 7);
    const {
      incomeCents,
      expenseCents,
      incomeCount,
      expenseCount,
      adjustmentCents,
      closed,
      missing,
      comparison,
    } = await readMonthSummary(db, assistant.userId, { month, started });
    const netCents = incomeCents - expenseCents;
    return {
      summary: `${monthLabel(month)}${progressInWords(month, today)}: ingresos de ${inWords(incomeCents)} y gastos de ${inWords(expenseCents)}; balance: ${inWords(netCents)}.${missingInWords(missing, { month, inProgress })}`,
      month,
      in_progress: inProgress,
      closed,
      income: toPesos(incomeCents),
      expenses: toPesos(expenseCents),
      net: toPesos(netCents),
      expense_count: expenseCount,
      income_count: incomeCount,
      adjustments: toPesos(adjustmentCents),
      ...comparison,
    };
  },
});

/** Con cuántos días de anticipación se avisa de una plantilla. */
const UPCOMING_DAYS = 7;

const getUpcoming = defineTool({
  name: "get_upcoming",
  title: "Ver lo que toca",
  description: `Lo que la persona tiene por hacer: plantillas que ya tocaban, las de los próximos ${UPCOMING_DAYS} días, tarjetas por pagar y el mes que falta cerrar. Cerrar el mes solo se hace en la app.
Con \`month\`, en cambio, lo que falta por registrar y por pagar en ese mes:
- totals: lo que suman sus plantillas, cada tipo aparte; una transferencia no es gasto. No es el total del mes: lo ya registrado no entra (eso lo da get_month_summary), ni lo que no tiene plantilla con fecha.
- Las plantillas que usan una cuenta o categoría archivada también cuentan: se registran eligiendo otra.
- templates: las que se suman. \`date\` es el día que toca en ese mes; \`next_date\`, la siguiente fecha de la plantilla, que puede ser de un mes anterior.
- templates_without_amount: tocan ese mes y no se suman, porque su monto se sabe al registrar. No lo estimes: dilo aparte.
- cards_to_pay: lo que falta pagar del último corte, si vence ese mes; sin fecha de pago capturada, se supone el último día del mes del corte. No se suma, porque puede haber una plantilla para ese mismo pago. Los cortes que aún no llegan no aparecen.
- En el mes de hoy, summary dice además cuántas plantillas de meses anteriores siguen sin registrar; no están en las listas ni en totals: se ven sin \`month\`. cards_to_pay incluye las que vencían antes y siguen sin pagarse.
- En un mes anterior al de hoy solo queda lo que no se registró.`,
  effect: "read",
  input: z.strictObject({
    month: monthSchema
      .optional()
      .describe("Mes «YYYY-MM». Si falta, lo pendiente de hoy y de los próximos días."),
  }),
  run: async ({ db, assistant: { userId }, today }, { month }) => {
    if (month) return readUpcomingMonth(db, userId, { month, today });
    const [templates, catalog] = await Promise.all([
      findTemplates(db, userId),
      readCatalog(db, userId),
    ]);
    const [cards, monthToClose] = await Promise.all([
      findCardsToPay(db, userId, catalog.accounts, today),
      findMonthToClose(db, userId, catalog.accounts, today),
    ]);
    const scheduledIn = (from: string, to: string) =>
      templates
        .filter((t): t is Template & { nextDate: string } => t.nextDate !== null)
        .filter(({ nextDate }) => nextDate > from && nextDate <= to)
        .toSorted((a, b) => a.nextDate.localeCompare(b.nextDate))
        .map((template) => viewTemplate(catalog, template));
    const due = scheduledIn("", today);
    const upcoming = scheduledIn(today, addDays(today, UPCOMING_DAYS));
    const todo = [
      due.length > 0 && `${due.length} por registrar`,
      upcoming.length > 0 && `${upcoming.length} en los próximos ${UPCOMING_DAYS} días`,
      ...cards.map(
        ({ account, remainingCents }) =>
          `${inWords(remainingCents)} por pagar en «${account.name}»`,
      ),
      monthToClose && `${monthLabel(monthToClose)} sin cerrar`,
    ].filter(Boolean);
    return {
      summary: todo.length > 0 ? `${todo.join("; ")}.` : "No hay nada por hacer.",
      due_templates: due,
      upcoming_templates: upcoming,
      cards_to_pay: cards.map(viewCardToPay),
      month_to_close: monthToClose,
    };
  },
});

const reconcileAccount = defineTool({
  name: "reconcile_account",
  title: "Cuadrar una cuenta",
  description:
    "Compara el saldo que la persona ve en su banco con el de la app y da la diferencia con pistas de lo que puede explicarla. No guarda ni corrige nada: las pistas son para que la persona decida.",
  effect: "read",
  input: z.strictObject({
    account_id: idField("La cuenta que se cuadra."),
    balance: balanceField.describe(
      "Lo que el banco dice hoy, como texto: «1234.50». En una tarjeta de crédito, el crédito disponible.",
    ),
  }),
  run: async ({ db, assistant: { userId }, today }, { account_id, balance }) => {
    const [comparison, catalog] = await Promise.all([
      compareAccount(db, userId, account_id, { today, answeredCents: balance }),
      readCatalog(db, userId),
    ]);
    const { account, bankCents, expectedCents, differenceCents, pendingIds, hints } = comparison;
    const difference = inWords(Math.abs(differenceCents));
    return {
      summary:
        differenceCents === 0
          ? `«${account.name}» cuadra.`
          : `En «${account.name}» el banco tiene ${difference} ${differenceCents > 0 ? "más" : "menos"} que la app.`,
      matches: differenceCents === 0,
      /** Como saldos: en crédito, negativo es lo que se debe. */
      bank_balance: toPesos(bankCents),
      app_balance: toPesos(expectedCents),
      difference: toPesos(differenceCents),
      /** Los que la persona apartó en el cierre porque el banco no los muestra: ya no están en `app_balance`. */
      excluded_pending_ids: pendingIds,
      hints: hints.map((hint) => viewHint(catalog, hint)),
    };
  },
});

export const consultTools = [
  getBalances,
  searchMovements,
  sumMovementsTool,
  getMonthSummary,
  getUpcoming,
  listAccounts,
  listCategories,
  listTemplates,
  reconcileAccount,
];
