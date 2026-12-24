import {
  type Account,
  coveredDate,
  EARLY_DAYS,
  formatMoney,
  fullDate,
  type Movement,
  type MovementInput,
  type NewMovement,
  toPesos,
} from "contract";
import { z } from "zod";
import { findAccounts } from "../accounts/accounts.repository.ts";
import type { AssistantRequest } from "../assistants/assistant-changes.ts";
import { type Asked, recordOnce, undoChange } from "../assistants/assistant-records.service.ts";
import { dateInFuture, movementNotFound } from "../movements/movement-errors.ts";
import { accountsOf } from "../movements/movement-references.ts";
import { findMovement } from "../movements/movements.repository.ts";
import { createMovement, editMovement } from "../movements/movements.service.ts";
import { templateNotFound } from "../templates/template-errors.ts";
import { findTemplates } from "../templates/templates.repository.ts";
import { amountField, dateField, idField, keyField, nameField, noteField } from "./fields.ts";
import {
  adjustmentOnlyInApp,
  onlyTransferHasDestination,
  templateNeedsAmount,
  templateWithoutDate,
  transferHasNoCategory,
} from "./mcp-errors.ts";
import { defineTool, type ToolContext } from "./tool.ts";
import { inList, readCatalog, titleOf, viewMovement } from "./views.ts";

/** Registrar, corregir y deshacer se cuentan solo con la frase, salvo que la persona haya pedido algo más. */
const ONLY_THE_PHRASE = { after: "Después de la frase, no agregues nada que no te haya pedido." };

/** Las cuentas del movimiento, con el saldo que quedó. */
async function accountsAfter(
  { db, assistant }: ToolContext,
  movement: Pick<Movement, "accountId" | "toAccountId">,
) {
  const ids = accountsOf(movement);
  return (await findAccounts(db, assistant.userId)).filter(({ id }) => ids.includes(id));
}

const viewBalances = (accounts: Account[]) =>
  accounts.map(({ id, name, balanceCents }) => ({
    account_id: id,
    account: name,
    balance: toPesos(balanceCents),
  }));

const balancesInWords = (accounts: Account[]) =>
  `${inList.format(accounts.map(({ name, balanceCents }) => `«${name}» queda en ${formatMoney(balanceCents)}`))}.`;

/** De qué fecha de su plantilla contó el movimiento y cuál sigue. La siguiente falta si ya no se repite o se borró. */
async function templateDates(
  { db, assistant, today }: ToolContext,
  { templateId, templateDueDate }: Pick<Movement, "templateId" | "templateDueDate">,
) {
  if (!templateId) return undefined;
  const nextDate = (await findTemplates(db, assistant.userId)).find(
    ({ id }) => id === templateId,
  )?.nextDate;
  if (!nextDate && !templateDueDate) return undefined;
  const covered = templateDueDate
    ? `Cuenta como la del ${fullDate(templateDueDate, today)}`
    : "No cuenta como la de ninguna fecha";
  return {
    said: `${covered}${nextDate ? `; la siguiente es la del ${fullDate(nextDate, today)}` : ""}.`,
    fields: {
      ...(templateDueDate && { covered_date: templateDueDate }),
      ...(nextDate && { next_date: nextDate }),
    },
  };
}

/** Guarda una vez por clave y cuenta qué quedó. */
async function save(
  context: ToolContext,
  action: "create" | "edit",
  key: string,
  asked: Asked,
  write: (request: AssistantRequest) => Promise<Movement>,
) {
  const { db, assistant, today } = context;
  const recorded = await recordOnce(db, assistant, { key, asked, today }, write);
  const { changeId, movementId, movement, repeated, exists } = recorded;
  if (!repeated) context.notify(action);
  const [catalog, accounts, dates] = await Promise.all([
    readCatalog(db, assistant.userId),
    accountsAfter(context, movement),
    // Lo que se borró después ya no cumple ninguna fecha, y una corrección no las cambia.
    action === "create" && exists ? templateDates(context, movement) : undefined,
  ]);
  // «Guardado» no cambia con lo que se guardó, como en la app.
  const done = action === "create" ? "guardado" : "corregido";
  const status = !exists
    ? `ya estaba ${done}, pero lo borraste después`
    : repeated
      ? `ya estaba ${done} y no se repitió`
      : done;
  return {
    summary: [
      `${titleOf(catalog, movement)} ${status}.`,
      `${formatMoney(movement.cents)} el ${fullDate(movement.date, today)}.`,
      balancesInWords(accounts),
      ...(dates ? [dates.said] : []),
    ].join(" "),
    already_recorded: repeated,
    ...(!exists && { deleted_later: true }),
    change_id: changeId,
    movement: viewMovement(catalog, movementId, movement),
    balances: viewBalances(accounts),
    ...dates?.fields,
  };
}

/** El servicio acepta un día más, porque no sabe la zona de la persona; aquí sí se sabe. */
const recordNew = (
  context: ToolContext,
  key: string,
  asked: Asked,
  toMovement: () => NewMovement | Promise<NewMovement>,
) =>
  save(context, "create", key, asked, async (request) => {
    const { db, assistant, today } = context;
    const movement = await toMovement();
    if (movement.date > today) throw dateInFuture();
    return (await createMovement(db, assistant.userId, movement, request)).movement;
  });

const newFields = {
  idempotency_key: keyField,
  amount: amountField,
  account_id: idField("La cuenta de donde sale o a donde entra el dinero."),
  date: dateField
    .optional()
    .describe("El día en que pasó, «YYYY-MM-DD». Si falta, hoy. No puede ser futuro."),
  name: nameField.default(""),
  note: noteField.default(""),
};

const recordExpense = defineTool({
  name: "record_expense",
  title: "Registrar gasto",
  description:
    "Registra un gasto. Una compra con tarjeta de crédito es un gasto en la cuenta de la tarjeta, el día de la compra. Pagar la tarjeta no es un gasto: usa record_transfer.",
  effect: "add",
  tellFirst: ONLY_THE_PHRASE,
  input: z.strictObject({
    ...newFields,
    category_id: idField("Una categoría de gastos (`kind` expense)."),
  }),
  run: (context, { idempotency_key, ...input }) =>
    recordNew(context, idempotency_key, { tool: "record_expense", ...input }, () => ({
      type: "expense",
      categoryId: input.category_id,
      ...commonOf(context, input),
    })),
});

const recordIncome = defineTool({
  name: "record_income",
  title: "Registrar ingreso",
  description: "Registra dinero que entró a una cuenta, como un sueldo o un rendimiento.",
  effect: "add",
  tellFirst: ONLY_THE_PHRASE,
  input: z.strictObject({
    ...newFields,
    category_id: idField("Una categoría de ingresos (`kind` income)."),
  }),
  run: (context, { idempotency_key, ...input }) =>
    recordNew(context, idempotency_key, { tool: "record_income", ...input }, () => ({
      type: "income",
      categoryId: input.category_id,
      ...commonOf(context, input),
    })),
});

const recordTransfer = defineTool({
  name: "record_transfer",
  title: "Registrar transferencia",
  description:
    "Registra dinero que pasó de una cuenta propia a otra. Pagar la tarjeta es una transferencia hacia la cuenta de la tarjeta.",
  effect: "add",
  tellFirst: ONLY_THE_PHRASE,
  input: z.strictObject({
    ...newFields,
    account_id: idField("La cuenta de donde sale el dinero."),
    to_account_id: idField("La cuenta a donde llega."),
  }),
  run: (context, { idempotency_key, ...input }) =>
    recordNew(context, idempotency_key, { tool: "record_transfer", ...input }, () => ({
      type: "transfer",
      toAccountId: input.to_account_id,
      ...commonOf(context, input),
    })),
});

type CommonInput = Pick<MovementInput, "name" | "note"> & {
  amount: number;
  account_id: string;
  date?: string | undefined;
};

const commonOf = ({ today }: ToolContext, input: CommonInput) => ({
  cents: input.amount,
  accountId: input.account_id,
  date: input.date ?? today,
  name: input.name,
  note: input.note,
});

/** Lo que se puede decir distinto de la plantilla, o corregir. Lo que falta se queda como estaba. */
const changeFields = {
  amount: amountField.optional(),
  account_id: idField("Otra cuenta de origen.").optional(),
  to_account_id: idField("Otra cuenta de destino, solo en una transferencia.").optional(),
  category_id: idField("Otra categoría, del mismo tipo.").optional(),
  name: nameField.optional(),
  note: noteField.optional(),
};
type Changes = z.output<z.ZodObject<typeof changeFields>>;

type Changeable = Pick<
  Movement,
  "date" | "accountId" | "toAccountId" | "categoryId" | "name" | "note" | "cents"
> & { type: Exclude<Movement["type"], "adjustment"> };

/** Lo que había, con los cambios encima. */
function changed(
  from: Changeable,
  changes: Changes,
): Exclude<MovementInput, { type: "adjustment" }> {
  const common = {
    cents: changes.amount ?? from.cents,
    date: from.date,
    accountId: changes.account_id ?? from.accountId,
    name: changes.name ?? from.name,
    note: changes.note ?? from.note,
  };
  if (from.type === "transfer") {
    if (changes.category_id) throw transferHasNoCategory();
    return {
      type: from.type,
      toAccountId: changes.to_account_id ?? from.toAccountId ?? "",
      ...common,
    };
  }
  if (changes.to_account_id) throw onlyTransferHasDestination();
  return { type: from.type, categoryId: changes.category_id ?? from.categoryId ?? "", ...common };
}

const recordWithTemplate = defineTool({
  name: "record_with_template",
  title: "Registrar con plantilla",
  description: `Registra un movimiento con los datos de una plantilla. Manda solo lo que esta vez sea distinto. Si la plantilla tiene \`amount\` nulo, \`amount\` es obligatorio. Si ya tocaba o le faltan ${EARLY_DAYS} días o menos, cuenta como la de esa fecha y la plantilla avanza a la siguiente. Si falta más, no cuenta, salvo que la persona diga que es la siguiente: manda \`for_next_date\`. El movimiento conserva el día en que se hizo. El resumen dice de qué fecha contó.`,
  effect: "add",
  tellFirst: ONLY_THE_PHRASE,
  input: z.strictObject({
    idempotency_key: keyField,
    template_id: idField("La plantilla."),
    date: newFields.date,
    for_next_date: z
      .boolean()
      .optional()
      .describe(
        `\`true\` solo si la persona dice que es la de la siguiente fecha, aunque falten más de ${EARLY_DAYS} días. Ejemplo: ya pagó la renta del mes que entra. Cumple la fecha \`next_date\` de la plantilla: si no es la que dijo la persona, por ejemplo porque hay una atrasada, pregúntale antes de registrar.`,
      ),
    ...changeFields,
  }),
  run: (context, { idempotency_key, for_next_date: isForNext = false, ...input }) =>
    recordNew(
      context,
      idempotency_key,
      // `false` es lo mismo que no decirlo: así repetirlo de una u otra forma es la misma petición.
      { tool: "record_with_template", ...input, ...(isForNext && { for_next_date: true }) },
      async (): Promise<NewMovement> => {
        const { db, assistant, today } = context;
        const template = (await findTemplates(db, assistant.userId)).find(
          ({ id }) => id === input.template_id,
        );
        if (!template) throw templateNotFound();
        const cents = input.amount ?? template.cents;
        if (cents === null) throw templateNeedsAmount(template.name);
        if (isForNext && template.nextDate === null) throw templateWithoutDate(template.name);
        const templateDueDate = coveredDate(template.nextDate, today, isForNext);
        return {
          ...changed({ ...template, cents, date: input.date ?? today }, input),
          templateId: template.id,
          ...(templateDueDate && { templateDueDate }),
        };
      },
    ),
});

const correctMovement = defineTool({
  name: "correct_movement",
  title: "Corregir movimiento",
  description:
    "Cambia un movimiento que ya existe. Manda solo lo que cambia. No cambia el tipo: para eso, la persona lo hace en la app. Los ajustes no se pueden corregir aquí.",
  effect: "change",
  tellFirst: ONLY_THE_PHRASE,
  input: z
    .strictObject({
      idempotency_key: keyField,
      movement_id: idField("El movimiento, de search_movements."),
      date: dateField.optional().describe("Otro día, «YYYY-MM-DD». No puede ser futuro."),
      ...changeFields,
    })
    .refine(
      ({ idempotency_key: _key, movement_id: _id, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      { error: "Di qué cambia: al menos un dato además del movimiento." },
    ),
  run: (context, { idempotency_key, ...input }) =>
    save(
      context,
      "edit",
      idempotency_key,
      { tool: "correct_movement", ...input },
      async (request) => {
        const { db, assistant, today } = context;
        const current = await findMovement(db, assistant.userId, input.movement_id);
        if (!current) throw movementNotFound();
        const { type, updatedAt } = current;
        if (type === "adjustment") throw adjustmentOnlyInApp();
        const date = input.date ?? current.date;
        // La fecha futura que ya tenía es de la persona: no estorba para corregir lo demás.
        if (date !== current.date && date > today) throw dateInFuture();
        const content = changed({ ...current, type, date }, input);
        return editMovement(db, assistant.userId, current.id, content, {
          ...request,
          readAt: updatedAt,
        });
      },
    ),
});

const undoChangeTool = defineTool({
  name: "undo_change",
  title: "Deshacer",
  description:
    "Revierte algo que este mismo asistente registró o corrigió: lo registrado se borra y lo corregido vuelve a como estaba. Si el movimiento cambió después, no lo toca y lo dice. Repetirlo no hace nada.",
  effect: "change",
  tellFirst: ONLY_THE_PHRASE,
  input: z.strictObject({
    change_id: idField("El `change_id` que devolvió el registro o la corrección."),
  }),
  run: async (context, { change_id }) => {
    const { db, assistant } = context;
    const { change, alreadyUndone } = await undoChange(db, assistant, change_id, {
      type: "assistant",
      id: assistant.id,
    });
    if (!alreadyUndone) context.notify("undo");
    const [catalog, accounts] = await Promise.all([
      readCatalog(db, assistant.userId),
      accountsAfter(context, change.before ?? change.after),
    ]);
    // Con el nombre que tiene ahora: el de antes, si se deshizo una corrección.
    const title = `«${titleOf(catalog, change.before ?? change.after)}»`;
    const result = change.before
      ? `${title} volvió a como estaba.`
      : `${alreadyUndone ? "se" : "Se"} borró ${title}.`;
    return {
      summary: `${alreadyUndone ? "Ya se había deshecho: " : ""}${result} ${balancesInWords(accounts)}`,
      already_undone: alreadyUndone,
      change_id: change.id,
      movement_id: change.movementId,
      ...(change.before && {
        restored: viewMovement(catalog, change.movementId, change.before),
      }),
      balances: viewBalances(accounts),
    };
  },
});

export const recordTools = [
  recordExpense,
  recordIncome,
  recordTransfer,
  recordWithTemplate,
  correctMovement,
  undoChangeTool,
];
