import { type Account, localDateSchema } from "contract";
import { ChevronDown } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useToday } from "@/shared/hooks/useToday";
import { cn } from "@/shared/utils/cn";
import { KIND_LABELS } from "../../account-kinds.ts";
import { useAccountActions } from "../../api/useAccountActions.ts";
import { openingCentsOf, openingText } from "../opening-amount.ts";

type Field = "name" | "opening" | "openingDate";

const FIELD_OF: Record<string, Field> = {
  account_name_taken: "name",
  opening_date_has_movements: "openingDate",
};

export function AccountForm({ account }: { account?: Account }) {
  const today = useToday();
  const form = useRef<HTMLFormElement>(null);
  // Uno por formulario abierto: reintentar no crea otra.
  const [newId] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState(() => ({
    name: account?.name ?? "",
    kind: account?.kind ?? "checking",
    opening: account ? openingText(account.kind, account.openingCents) : "",
    openingDate: account?.openingDate ?? today,
    earnsYield: account?.earnsYield ?? false,
  }));
  const actions = useAccountActions();
  const { errors, isPending, run, reject, clearError } = useFormAction<Field>({
    form,
    fieldOf: FIELD_OF,
    onDone: useGoBack(CATALOG_PATH),
  });
  const isCredit = values.kind === "credit";

  function change(field: Field, value: string) {
    setValues((now) => ({ ...now, [field]: value }));
    clearError(field);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = values.name.trim();
    const openingCents = openingCentsOf(values.kind, values.opening);
    const hasDate = localDateSchema.safeParse(values.openingDate).success;
    if (!name || openingCents === null || !hasDate) {
      reject({
        ...(!name && { name: "Escribe un nombre." }),
        ...(openingCents === null && { opening: "Escribe una cantidad, como 1,250.50." }),
        ...(!hasDate && { openingDate: "Elige una fecha." }),
      });
      return;
    }
    const content = {
      name,
      kind: values.kind,
      openingCents,
      openingDate: values.openingDate,
      // Una de crédito no da rendimientos: ahí ni se pregunta.
      earnsYield: values.earnsYield && !isCredit,
    };
    run(() => (account ? actions.edit(account.id, content) : actions.create(newId, content)));
  }

  return (
    <form ref={form} noValidate onSubmit={submit} className="mt-5 flex flex-1 flex-col">
      <FieldRow label="Nombre" error={errors.name}>
        {(field) => (
          <input
            {...field}
            autoComplete="off"
            maxLength={60}
            value={values.name}
            onChange={(event) => change("name", event.target.value)}
          />
        )}
      </FieldRow>
      <FieldRow label="Tipo" error={undefined}>
        {({ className, ...field }) => (
          <span className="relative flex min-w-0 flex-1 items-center">
            <select
              {...field}
              className={cn(className, "appearance-none pr-6 [text-align-last:right]")}
              value={values.kind}
              onChange={(event) => {
                const kind = event.target.value as Account["kind"];
                setValues((now) => ({ ...now, kind }));
              }}
            >
              {Object.entries(KIND_LABELS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden
              className="pointer-events-none absolute right-0 size-[18px] text-muted-foreground"
              strokeWidth={1.8}
            />
          </span>
        )}
      </FieldRow>
      <FieldRow
        label={isCredit ? "Lo que debías" : "Saldo inicial"}
        error={errors.opening}
        note={
          isCredit && values.opening.trim().startsWith("-")
            ? "Con signo menos queda como saldo a tu favor."
            : undefined
        }
      >
        {(field) => (
          <input
            {...field}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={values.opening}
            onChange={(event) => change("opening", event.target.value)}
          />
        )}
      </FieldRow>
      <FieldRow
        label="En esta fecha"
        error={errors.openingDate}
        note="Lo anterior a este día no cuenta en el saldo."
      >
        {(field) => (
          <input
            {...field}
            type="date"
            max="9999-12-31"
            className={cn(field.className, "ml-auto w-auto flex-none appearance-none")}
            value={values.openingDate}
            onChange={(event) => change("openingDate", event.target.value)}
          />
        )}
      </FieldRow>
      {!isCredit && (
        <SwitchRow
          label="Da rendimientos"
          detail="Tu dinero gana intereses ahí"
          checked={values.earnsYield}
          onChange={(earnsYield) => setValues((now) => ({ ...now, earnsYield }))}
        />
      )}
      <FormActions
        error={errors.form}
        isPending={isPending}
        secondary={
          account && {
            label: account.archived ? "Restaurar cuenta" : "Archivar cuenta",
            onClick: () => run(() => actions.setArchived(account.id, !account.archived)),
          }
        }
      />
    </form>
  );
}
