import type { Account } from "contract";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { SelectRow } from "@/shared/components/SelectRow";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useToday } from "@/shared/hooks/useToday";
import { archiveQuestion } from "@/shared/utils/archive-question";
import { cn } from "@/shared/utils/cn";
import { KIND_LABELS } from "../../account-kinds.ts";
import { useAccountActions } from "../../api/useAccountActions.ts";
import { openingCentsOf, openingText } from "../opening-amount.ts";

/** Como se escribe en pantalla: el monto es texto y, en una de crédito, lo que se debe va en positivo. */
type Values = {
  name: string;
  kind: Account["kind"];
  opening: string;
  openingDate: string;
  earnsYield: boolean;
  /** Solo de una de crédito. Vacío si no se ha capturado. */
  statementDay: string;
};

/** Hasta el 28, que todos los meses lo tienen. */
const STATEMENT_DAYS = [
  { value: "", label: "Sin capturar" },
  ...Array.from({ length: 28 }, (_, i) => ({ value: `${i + 1}`, label: `${i + 1}` })),
];

/** El navegador solo entrega días que existen, o vacío. Un año de cinco cifras sí lo deja pasar. */
const isDay = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);

export function AccountForm({ account }: { account?: Account }) {
  const today = useToday();
  // Uno por formulario abierto: reintentar no crea otra.
  const [newId] = useState(() => crypto.randomUUID());
  const form = useForm<Values>({
    defaultValues: {
      name: account?.name ?? "",
      kind: account?.kind ?? "checking",
      opening: account ? openingText(account.kind, account.openingCents) : "",
      openingDate: account?.openingDate ?? today,
      earnsYield: account?.earnsYield ?? false,
      statementDay: account?.statementDay ? `${account.statementDay}` : "",
    },
  });
  const { control, register } = form;
  const { errors } = form.formState;
  const [kind, opening] = useWatch({ control, name: ["kind", "opening"] });
  const isCredit = kind === "credit";
  const actions = useAccountActions();
  const { isPending, run } = useFormAction({
    form,
    fieldOf: {
      account_name_taken: "name",
      opening_date_has_movements: "openingDate",
      statement_day_not_credit: "statementDay",
      month_closed: "openingDate",
    },
    onDone: useGoBack(CATALOG_PATH),
  });

  const submit = form.handleSubmit((values) => {
    const content = {
      name: values.name.trim(),
      kind: values.kind,
      // Ya pasó la validación: sí es una cantidad.
      openingCents: openingCentsOf(values.kind, values.opening) as number,
      openingDate: values.openingDate,
      // Una de crédito no da rendimientos: ahí ni se pregunta.
      earnsYield: values.earnsYield && values.kind !== "credit",
      ...(values.kind === "credit" && {
        statementDay: values.statementDay ? Number(values.statementDay) : null,
      }),
    };
    run(() => (account ? actions.edit(account.id, content) : actions.create(newId, content)));
  });

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        <FieldRow
          label="Nombre"
          error={errors.name?.message}
          field={register("name", {
            validate: (name) => name.trim() !== "" || "Escribe un nombre.",
          })}
        >
          {(input) => <input {...input} autoComplete="off" maxLength={60} />}
        </FieldRow>
        <FieldRow label="Tipo" field={register("kind")}>
          {({ className, ...input }) => (
            <span className="relative flex min-w-0 flex-1 items-center">
              <select
                {...input}
                className={cn(className, "appearance-none pr-6 [text-align-last:right]")}
              >
                {Object.entries(KIND_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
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
          error={errors.opening?.message}
          note={
            isCredit && opening.trim().startsWith("-")
              ? "Con signo menos queda como saldo a tu favor."
              : undefined
          }
          field={register("opening", {
            validate: (text, values) =>
              openingCentsOf(values.kind, text) !== null || "Escribe una cantidad, como 1,250.50.",
          })}
        >
          {(input) => (
            <input {...input} inputMode="decimal" autoComplete="off" placeholder="0.00" />
          )}
        </FieldRow>
        <FieldRow
          label="En esta fecha"
          error={errors.openingDate?.message}
          note="Lo anterior a este día no cuenta en el saldo."
          field={register("openingDate", {
            validate: (date) => isDay(date) || "Elige una fecha.",
          })}
        >
          {(input) => (
            <input
              {...input}
              type="date"
              max="9999-12-31"
              className={cn(input.className, "ml-auto w-auto flex-none appearance-none")}
            />
          )}
        </FieldRow>
        {isCredit ? (
          <SelectRow
            label="Día de corte"
            note="El día en que cierra tu estado de cuenta."
            options={STATEMENT_DAYS}
            error={errors.statementDay?.message}
            field={register("statementDay")}
          />
        ) : (
          <Controller
            control={control}
            name="earnsYield"
            render={({ field }) => (
              <SwitchRow
                label="Da rendimientos"
                detail="Al cerrar el mes, la app te propone registrar lo que ganaste"
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Card>
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        secondary={
          account?.archived
            ? {
                label: "Restaurar cuenta",
                onClick: () => run(() => actions.setArchived(account.id, false)),
              }
            : undefined
        }
        destructive={
          account && !account.archived
            ? {
                ...archiveQuestion(account.name),
                action: "Archivar cuenta",
                onConfirm: () => run(() => actions.setArchived(account.id, true)),
              }
            : undefined
        }
      />
    </form>
  );
}
