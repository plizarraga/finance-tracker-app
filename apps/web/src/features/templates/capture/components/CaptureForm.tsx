import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Category, MOVEMENT_TYPE_LABELS, type Template, TEMPLATE_TYPES } from "contract";
import { ChevronDown, Pencil } from "lucide-react";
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
import { BackButton } from "@/shared/components/BackButton";
import { DateSheet } from "@/shared/components/DateSheet";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { useFormAction } from "@/shared/hooks/useFormAction";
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
import { type Field, FieldGrid } from "./FieldGrid.tsx";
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

/** El monto, la card con lo demás, el teclado y Guardar. Con plantilla es Capturar; sin ella, un movimiento suelto. */
export function CaptureForm(props: Props) {
  const { template, start, corrected, id, initial, accounts, categories, onSaved } = props;
  const queryClient = useQueryClient();
  const today = useToday();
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

  /** Lo que se elige de nuevo ya no tiene el error de antes. */
  function choose(field: "categoryId" | "accountId" | "toAccountId" | "date", value: string) {
    setValue(field, value);
    form.clearErrors();
  }

  async function save() {
    // Desde aquí la fecha es esta, aunque cambie el día antes de reintentar.
    setValue("date", values.date);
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
  const fields: Field[] = [];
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
      <title>{`${template ? values.name : MOVEMENT_TYPE_LABELS[kind]} · Finanzas`}</title>
      <header className="-mx-1 flex min-h-12 items-center">
        <BackButton fallback={start?.returnTo ?? REGISTER_PATH} />
        <h1 className="flex min-w-0 flex-1 justify-center font-semibold">
          <button
            type="button"
            onClick={() => open(template ? "name" : "kind")}
            className="flex min-h-12 min-w-12 items-center justify-center gap-1.5 px-2 transition-opacity active:opacity-55"
          >
            <span className="line-clamp-2 leading-tight wrap-anywhere">
              {template ? values.name : MOVEMENT_TYPE_LABELS[kind]}
              {template && (
                <>
                  <span className="sr-only">, cambiar nombre</span>
                  {/* El espacio duro lo deja junto a la última palabra si el nombre ocupa dos líneas. */}
                  {"\u00a0"}
                  <Pencil
                    aria-hidden
                    className="inline size-4 text-muted-foreground"
                    strokeWidth={1.8}
                  />
                </>
              )}
            </span>
            {!template && (
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.8}
              />
            )}
          </button>
        </h1>
        <span className="w-12 shrink-0" />
      </header>

      <AmountEntry
        amount={values.amount}
        onChange={(amount) => setValue("amount", amount)}
        fields={<FieldGrid fields={fields} />}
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
