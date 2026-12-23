import { useQueryClient } from "@tanstack/react-query";
import {
  type Category,
  MAX_NAME_LENGTH,
  MAX_NEXT_DATE,
  MAX_NOTE_LENGTH,
  MAX_REPEAT_MONTHS,
  MIN_NEXT_DATE,
  MOVEMENT_TYPE_LABELS,
  type Template,
  TEMPLATE_TYPES,
} from "contract";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { reserveAttempt } from "@/core/http/create-once";
import type { AccountName } from "@/features/accounts/api/account-names";
import { CategoryField } from "@/features/movements/components/CategoryField";
import { Card } from "@/shared/components/Card";
import { DateRow } from "@/shared/components/DateRow";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { SelectRow } from "@/shared/components/SelectRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useToday } from "@/shared/hooks/useToday";
import { activeOptions } from "@/shared/utils/active-options";
import { fullDate } from "@/shared/utils/dates";
import { isAmount } from "@/shared/utils/money";
import { changedMeanwhile, changeTemplate, createTemplate } from "../../api/template-writes.ts";
import { useTemplateActions } from "../../api/useTemplateActions.ts";
import { TEMPLATES_PATH } from "../../template-paths.ts";
import { templateInput } from "../../utils/template-content.ts";
import {
  changesOf,
  contentOf,
  REPEAT_OPTIONS,
  type TemplateValues,
  valuesOf,
} from "../template-values.ts";

type Props = {
  /** La que se edita. */
  template?: Template | undefined;
  /** Con qué empieza una nueva. */
  draft?: Partial<Template> | undefined;
  accounts: AccountName[];
  categories: Category[];
};

const TYPE_OPTIONS = TEMPLATE_TYPES.map((value) => ({ value, label: MOVEMENT_TYPE_LABELS[value] }));

export function TemplateForm({ template, draft, accounts, categories }: Props) {
  const queryClient = useQueryClient();
  const today = useToday();
  const goBack = useGoBack(TEMPLATES_PATH);
  const actions = useTemplateActions(today);
  // Uno por formulario abierto: reintentar no crea otra.
  const [newId] = useState(() => crypto.randomUUID());
  const form = useForm<TemplateValues>({
    defaultValues: valuesOf(template ?? draft ?? {}),
    // Lo que llegue nuevo de la API se ve, menos en lo que ya se tocó.
    ...(template && {
      values: valuesOf(template),
      resetOptions: { keepDirtyValues: true, keepErrors: true },
    }),
  });
  const { control, register, setValue } = form;
  const { errors, dirtyFields } = form.formState;
  const [kind, accountId, toAccountId, repeat] = useWatch({
    control,
    name: ["kind", "accountId", "toAccountId", "repeat"],
  });
  const isTransfer = kind === "transfer";
  /** La fecha que tenía cuando se empezó a cambiar. */
  const [dateBefore, setDateBefore] = useState<string | null>();
  const noteDateBefore = () => {
    if (dateBefore === undefined) setDateBefore(template?.nextDate ?? null);
  };

  const { isPending, run } = useFormAction({
    form,
    fieldOf: {
      account_archived: "accountId",
      category_archived: "categoryId",
      category_kind_mismatch: "categoryId",
      same_account: "toAccountId",
    },
    onDone: goBack,
  });

  const save = (id: string, values: TemplateValues) =>
    changeTemplate(queryClient, id, (fresh) => {
      if (repeat !== "0" && dirtyFields.nextDate && fresh.nextDate !== dateBefore) {
        setDateBefore(undefined);
        form.resetField("nextDate", { defaultValue: fresh.nextDate ?? "" });
        throw changedMeanwhile(
          409,
          fresh.nextDate
            ? `La plantilla ya pasó al ${fullDate(fresh.nextDate, today)}. Revisa la fecha y guarda.`
            : "La plantilla dejó de repetirse. Revisa la fecha y guarda.",
        );
      }
      return changesOf(values, dirtyFields, fresh);
    });

  const create = (values: TemplateValues) => {
    const input = templateInput({ ...contentOf(values), pinned: false });
    const { id, content } = reserveAttempt(queryClient, input, newId);
    return createTemplate(queryClient, id, content);
  };

  const submit = form.handleSubmit((values) =>
    run(() => (template ? save(template.id, values) : create(values))),
  );

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        {!template && (
          <SelectRow
            label="Tipo"
            options={TYPE_OPTIONS}
            // Cada tipo tiene sus categorías.
            field={register("kind", { onChange: () => setValue("categoryId", "") })}
          />
        )}
        <FieldRow
          label="Nombre"
          error={errors.name?.message}
          field={register("name", {
            validate: (name) => name.trim() !== "" || "Escribe un nombre.",
          })}
        >
          {(input) => <input {...input} autoComplete="off" maxLength={MAX_NAME_LENGTH} />}
        </FieldRow>
        <FieldRow
          label="Monto"
          error={errors.amount?.message}
          field={register("amount", { validate: (text) => !text.trim() || isAmount(text) })}
        >
          {(input) => (
            <input
              {...input}
              inputMode="decimal"
              autoComplete="off"
              placeholder="Preguntar cada vez"
            />
          )}
        </FieldRow>
        {!isTransfer && (
          <Controller
            control={control}
            name="categoryId"
            rules={{
              validate: (id, values) =>
                values.kind === "transfer" || id !== "" || "Elige una categoría.",
            }}
            render={({ field }) => (
              <CategoryField
                kind={kind}
                categories={categories}
                current={template?.categoryId}
                error={errors.categoryId?.message}
                field={field}
              />
            )}
          />
        )}
        <SelectRow
          label={isTransfer ? "Sale de" : "Cuenta"}
          isEmpty={!accountId}
          options={activeOptions(accounts, template?.accountId)}
          error={errors.accountId?.message}
          field={register("accountId", { validate: (id) => id !== "" || "Elige una cuenta." })}
        />
        {isTransfer && (
          <SelectRow
            label="A dónde va"
            isEmpty={!toAccountId}
            options={activeOptions(accounts, template?.toAccountId)}
            error={errors.toAccountId?.message}
            field={register("toAccountId", {
              validate: (id, values) =>
                values.kind !== "transfer" ||
                (id === "" ? "Elige una cuenta." : id !== values.accountId || "Elige otra cuenta."),
            })}
          />
        )}
        <SelectRow
          label="Se repite"
          options={REPEAT_OPTIONS}
          field={register("repeat", {
            onChange: () => {
              // La fecha se enseña al activarlo, con hoy.
              if (form.getValues("repeat") === "0" || form.getValues("nextDate")) return;
              noteDateBefore();
              setValue("nextDate", today, { shouldDirty: true });
            },
          })}
        />
        {repeat === "other" && (
          <FieldRow
            label="Cada cuántos meses"
            error={errors.months?.message}
            field={register("months", {
              validate: (text, values) =>
                values.repeat !== "other" ||
                (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_REPEAT_MONTHS) ||
                `Escribe un número de 1 a ${MAX_REPEAT_MONTHS}.`,
            })}
          >
            {(input) => (
              <input
                {...input}
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                placeholder="3"
              />
            )}
          </FieldRow>
        )}
        {repeat !== "0" && (
          <DateRow
            label="Próxima fecha"
            min={MIN_NEXT_DATE}
            max={MAX_NEXT_DATE}
            error={errors.nextDate?.message}
            field={register("nextDate", {
              onChange: noteDateBefore,
              validate: (date, values) =>
                values.repeat === "0" ||
                (date >= MIN_NEXT_DATE && date <= MAX_NEXT_DATE) ||
                "Elige una fecha.",
            })}
          />
        )}
        <FieldRow label="Nota" error={errors.note?.message} field={register("note")}>
          {(input) => (
            <input
              {...input}
              autoComplete="off"
              maxLength={MAX_NOTE_LENGTH}
              placeholder="Opcional"
            />
          )}
        </FieldRow>
      </Card>
      <p className="mt-4 px-2 text-[15px] text-muted-foreground">
        {repeat === "0"
          ? "La encuentras en Registrar cuando la necesites."
          : "El día que toca aparece primero en Registrar. Tú la confirmas."}
      </p>
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        destructive={
          template && {
            title: `¿Borrar «${template.name}»?`,
            consequence: "Ya no aparece en Registrar. Lo que guardaste con ella se conserva.",
            action: "Borrar plantilla",
            // El resultado se cuenta en la lista, donde se puede deshacer.
            onConfirm: () => {
              if (actions.remove(template)) goBack();
            },
          }
        }
      />
    </form>
  );
}
