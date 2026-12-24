import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Category,
  coveredDate,
  MOVEMENT_TYPE_LABELS,
  type Template,
  TEMPLATE_TYPES,
} from "contract";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { REGISTER_PATH } from "@/core/config/paths";
import type { AccountName } from "@/features/accounts/api/account-names";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { latestAccount } from "@/features/accounts/latest-account";
import type { SavedMovement } from "@/features/movements/api/movement-writes";
import { useNewMovement } from "@/features/movements/api/useNewMovement";
import { CategorySheet } from "@/features/movements/components/CategorySheet";
import { useProposedAccounts } from "@/features/movements/api/useProposedAccounts";
import { namesOf } from "@/features/movements/utils/describe-movement";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { DateSheet } from "@/shared/components/DateSheet";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { TogglePill } from "@/shared/components/TogglePill";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { briefDate } from "@/shared/utils/dates";
import { keypadCents } from "@/shared/utils/keypad";
import {
  type CaptureValues,
  captureContent,
  correctedContent,
  missingChoice,
} from "../capture-values.ts";
import type { QueuedMovement } from "../../outbox/outbox-storage.ts";
import { outboxWriter } from "../../outbox/outbox.ts";
import type { BlankCaptureState } from "../../template-paths.ts";
import { earlyLabel, earlyNote } from "../../utils/template-phrases.ts";
import type { Choice } from "@/shared/components/ChoiceRow";
import { blankTitle } from "../blank-title.ts";
import { CaptureHeader } from "./CaptureHeader.tsx";
import { FieldGrid } from "./FieldGrid.tsx";
import { NameSheet } from "./NameSheet.tsx";

export type Saved = SavedMovement & { values: CaptureValues };

type Props = {
  template?: Template | undefined;
  start?: BlankCaptureState["start"] | undefined;
  corrected?: QueuedMovement | undefined;
  /** El de `corrected`, si se guarda con el mismo. */
  id?: string | undefined;
  initial: CaptureValues;
  accounts: AccountName[];
  categories: Category[];
  onSaved: (saved: Saved) => void;
};

const MISSING_LABELS = {
  account: "Elige la cuenta",
  destination: "Elige a dónde va",
  category: "Elige la categoría",
};
const ACCOUNT_QUESTIONS = {
  expense: "¿Con qué pagaste?",
  income: "¿A dónde entró?",
  transfer: "¿De dónde sale?",
};

/** El monto, los demás datos y Guardar. Con plantilla es Capturar; sin ella, un movimiento suelto. */
export function CaptureForm(props: Props) {
  const { template, start, corrected, id, initial, accounts, categories, onSaved } = props;
  const queryClient = useQueryClient();
  const today = useToday();
  const isDesktop = useIsDesktop();
  const { sheet, open, close } = useSheet();
  const form = useForm<CaptureValues>({ defaultValues: initial });
  const { control, setValue } = form;
  const typed = useWatch({ control }) as CaptureValues;

  const active = accounts.filter((account) => !account.archived);
  // Lo que falta en una plantilla o en uno por corregir se elige: proponerlo lo cambiaría sin decirlo.
  const isBlank = template === undefined && typed.kind !== corrected?.content.type;
  const proposed = useProposedAccounts(typed.kind, active, isBlank);
  // La propuesta puede llegar cuando ya se eligió esa misma como destino: lo elegido se queda.
  const accountId =
    typed.accountId || (proposed.accountId === typed.toAccountId ? "" : proposed.accountId);
  const toAccountId = typed.toAccountId || proposed.toAccountId;
  const values: CaptureValues = {
    ...typed,
    name: typed.name || (template?.name ?? ""),
    accountId,
    // Al elegir como origen la que era el destino, hay que elegir otro.
    toAccountId: toAccountId === accountId ? "" : toAccountId,
    date: typed.date || today,
  };
  const { kind } = values;
  const cents = keypadCents(values.amount);
  const missing = missingChoice(values);
  const names = namesOf(accounts, categories);

  const movement = useNewMovement({
    id,
    titleOf: ({ name }) => name || (names.get(values.categoryId) ?? ""),
    noteOf: (content) => earlyNote(content, today),
    // Solo lo que empieza en Registrar espera a la red: las demás pantallas enseñan saldos que ya deben contarlo.
    writer: start?.returnTo ? undefined : outboxWriter(queryClient),
  });
  const { isUnsaved } = movement;
  const { isPending, run } = useFormAction({
    form,
    fieldOf: {
      account_archived: "accountId",
      category_archived: "categoryId",
      category_kind_mismatch: "categoryId",
      same_account: "toAccountId",
      date_before_opening: "date",
      date_in_future: "date",
      month_closed: "date",
    },
    onDone: () => {
      const saved = movement.latest();
      if (!saved) return;
      if (start?.returnTo) movement.announce(saved);
      onSaved({ ...saved, values: { ...values, date: typed.date } });
    },
  });

  const nextDate = template?.nextDate ?? null;
  // A una semana o menos cuenta sola: preguntarlo estorbaría.
  const farDate = typed.earlyDate || (coveredDate(nextDate, today) ? "" : (nextDate ?? ""));
  // La plantilla avanza antes de que se cierre el formulario: al guardar se queda la que se veía.
  const [savingDate, setSavingDate] = useState("");
  // Sin saber si llegó tampoco cambia: corregir uno que ya está no cambia qué fecha cumple.
  const optionDate = isPending || isUnsaved ? savingDate : farDate;

  /** Lo que se elige de nuevo ya no tiene el error de antes. */
  function choose(
    field: "categoryId" | "accountId" | "toAccountId" | "date" | "earlyDate",
    value: string,
  ) {
    setValue(field, value);
    form.clearErrors();
  }

  async function save() {
    // Desde aquí la fecha es esta, aunque cambie el día antes de reintentar.
    setValue("date", values.date);
    setSavingDate(farDate);
    await movement.save(JSON.stringify(values), () =>
      corrected ? correctedContent(values, corrected) : captureContent(values, template, today),
    );
  }

  function submit() {
    if (cents === 0) return;
    // Un error de la API no es de un campo registrado: sin quitarlo, `handleSubmit` no manda.
    form.clearErrors();
    if (missing) open(missing);
    else void form.handleSubmit(() => run(save))();
  }

  // Sin los saldos todavía no se sabe desde cuándo aceptan movimientos.
  const opening = latestAccount(useQuery(accountsQuery).data ?? [], [
    accountId,
    values.toAccountId,
  ]);
  const accountOptions = (excluded?: string) =>
    active.filter(({ id }) => id !== excluded).map(({ id, name }) => ({ value: id, label: name }));
  const notes = template ? archivedNotes(template, values, accounts, categories) : [];
  if (corrected?.rejection) notes.push(`No se pudo enviar. ${corrected.rejection.message}`);
  const cutoff = start?.cutoff;
  if (cutoff && values.date > cutoff.date) notes.push(cutoff.note);
  const { errors } = form.formState;
  const isTransfer = kind === "transfer";
  // La de la plantilla no se enseña, salvo que ya no sirva.
  const showsCategory =
    !isTransfer && (values.categoryId !== template?.categoryId || errors.categoryId !== undefined);
  const isMissing = (choice: typeof missing) => cents > 0 && missing === choice;
  const fields: Choice[] = [];
  // En el teléfono el tipo es el título.
  if (isDesktop && !template) {
    fields.push({ label: "Tipo", value: MOVEMENT_TYPE_LABELS[kind], onClick: () => open("kind") });
  }
  if (showsCategory) {
    fields.push({
      label: "Categoría",
      value: names.get(values.categoryId) ?? "",
      isMissing: isMissing("category"),
      error: errors.categoryId?.message,
      onClick: () => open("category"),
    });
  }
  fields.push({
    label: isTransfer ? "Sale de" : "Cuenta",
    value: names.get(values.accountId) ?? "",
    isLoading: proposed.isPending && !values.accountId,
    isMissing: isMissing("account"),
    error: errors.accountId?.message,
    onClick: () => open("account"),
  });
  if (isTransfer) {
    fields.push({
      label: "A dónde va",
      value: names.get(values.toAccountId) ?? "",
      isLoading: proposed.isPending && !values.toAccountId,
      isMissing: isMissing("destination"),
      error: errors.toAccountId?.message,
      onClick: () => open("destination"),
    });
  }
  fields.push({
    label: "Fecha",
    value: briefDate(values.date, today),
    error: errors.date?.message,
    onClick: () => open("date"),
  });
  // Con plantilla, el nombre es el título.
  if (!template) {
    fields.push({
      label: "Nombre",
      value: values.name,
      placeholder: "Opcional",
      onClick: () => open("name"),
    });
  }

  return (
    <>
      <CaptureHeader
        title={template ? values.name : MOVEMENT_TYPE_LABELS[kind]}
        isName={template !== undefined}
        desktopTitle={template ? values.name : blankTitle(corrected !== undefined)}
        fallback={start?.returnTo ?? REGISTER_PATH}
        onClick={() => open(template ? "name" : "kind")}
      />

      <AmountEntry
        amount={values.amount}
        onChange={(amount) => setValue("amount", amount)}
        fields={
          <>
            <FieldGrid fields={fields} />
            {optionDate && (
              <TogglePill
                label={earlyLabel(optionDate, today)}
                checked={typed.earlyDate !== ""}
                isBusy={isUnsaved}
                onChange={(isEarly) => choose("earlyDate", isEarly ? optionDate : "")}
              />
            )}
          </>
        }
        notes={notes}
        error={isUnsaved ? "No se guardó. Revisa tu internet." : errors.root?.server?.message}
        isPending={isPending}
        isEmpty={cents === 0}
        missingLabel={cents > 0 && missing ? MISSING_LABELS[missing] : undefined}
        submitLabel={isUnsaved ? "Reintentar" : "Guardar"}
        onSubmit={submit}
      />

      {sheet === "kind" && (
        <OptionSheet
          title="¿Qué es?"
          options={TEMPLATE_TYPES.map((value) => ({ value, label: MOVEMENT_TYPE_LABELS[value] }))}
          selected={kind}
          onSelect={(next) => {
            if (next === kind) return;
            setValue("kind", next);
            // Cada tipo tiene sus categorías y su cuenta de costumbre.
            for (const field of ["categoryId", "accountId", "toAccountId"] as const) {
              setValue(field, "");
            }
          }}
          onClose={close}
        />
      )}
      {sheet === "category" && kind !== "transfer" && (
        <CategorySheet
          kind={kind}
          categories={categories}
          today={today}
          selected={values.categoryId}
          onSelect={(id) => choose("categoryId", id)}
          onClose={close}
        />
      )}
      {sheet === "account" && (
        <OptionSheet
          title={ACCOUNT_QUESTIONS[kind]}
          options={accountOptions()}
          selected={values.accountId}
          onSelect={(id) => {
            choose("accountId", id);
          }}
          onClose={close}
        >
          {active.length === 0 && (
            <p className="py-4 text-secondary-foreground">
              Primero crea una cuenta en Tú → Cuentas y categorías.
            </p>
          )}
        </OptionSheet>
      )}
      {sheet === "destination" && (
        <OptionSheet
          title="¿A dónde va?"
          options={accountOptions(values.accountId)}
          selected={values.toAccountId}
          onSelect={(id) => {
            setValue("accountId", values.accountId);
            choose("toAccountId", id);
          }}
          onClose={close}
        />
      )}
      {sheet === "date" && (
        <DateSheet
          today={today}
          value={typed.date}
          min={opening?.openingDate}
          onSelect={(date) => choose("date", date)}
          onClose={close}
        />
      )}
      {sheet === "name" && (
        <NameSheet
          value={values.name}
          onSelect={(name) => setValue("name", name)}
          onClose={close}
        />
      )}
    </>
  );
}

/** Por qué hay algo sin elegir en una plantilla que sí lo tenía. */
function archivedNotes(
  template: Template,
  values: CaptureValues,
  accounts: AccountName[],
  categories: Category[],
): string[] {
  const archived = <T extends { id: string; archived: boolean }>(list: T[], id: string | null) =>
    list.find((one) => one.id === id && one.archived);
  const notes: string[] = [];
  const from = archived(accounts, template.accountId);
  const to = archived(accounts, template.toAccountId);
  const category = archived(categories, template.categoryId);
  if (from && !values.accountId) notes.push(`La cuenta «${from.name}» está archivada. Elige otra.`);
  if (to && !values.toAccountId) notes.push(`La cuenta «${to.name}» está archivada. Elige otra.`);
  if (category && !values.categoryId) {
    notes.push(`La categoría «${category.name}» está archivada. Elige otra.`);
  }
  return notes;
}
