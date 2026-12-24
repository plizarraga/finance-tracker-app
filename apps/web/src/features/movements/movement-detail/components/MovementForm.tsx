import { useQueryClient } from "@tanstack/react-query";
import {
  type Account,
  type Category,
  latestMovementDate,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  type Movement,
  parseCents,
  type TemplateType,
} from "contract";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { latestAccount } from "@/features/accounts/latest-account";
import { deleteArrived } from "@/features/templates/outbox/outbox";
import { NEW_TEMPLATE_PATH, type NewTemplateState } from "@/features/templates/template-paths";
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
import { amountText, isAmount } from "@/shared/utils/money";
import { editMovement, movementInput, restoreMovement } from "../../api/movement-writes.ts";
import { CategoryField } from "../../components/CategoryField.tsx";
import { MOVEMENTS_PATH } from "../../movement-paths.ts";

type Values = {
  name: string;
  amount: string;
  categoryId: string;
  accountId: string;
  toAccountId: string;
  date: string;
  note: string;
};

const DELETE_LABELS: Record<Movement["type"], string> = {
  expense: "Borrar gasto",
  income: "Borrar ingreso",
  transfer: "Borrar transferencia",
  adjustment: "Borrar ajuste",
};

type Props = { movement: Movement; title: string; accounts: Account[]; categories: Category[] };

export function MovementForm({ movement, title, accounts, categories }: Props) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  const navigate = useNavigate();
  const today = useToday();
  const goBack = useGoBack(MOVEMENTS_PATH);
  const form = useForm<Values>({
    defaultValues: {
      name: movement.name,
      amount: amountText(movement.cents),
      categoryId: movement.categoryId ?? "",
      accountId: movement.accountId,
      toAccountId: movement.toAccountId ?? "",
      date: movement.date,
      note: movement.note,
    },
  });
  const { control, register } = form;
  const { errors } = form.formState;
  const [accountId, toAccountId] = useWatch({
    control,
    name: ["accountId", "toAccountId"],
  });
  const isTransfer = movement.type === "transfer";
  const [max] = useState(() => latestMovementDate(new Date()));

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
    onDone: goBack,
  });

  /** El movimiento con lo escrito. */
  const edited = ({ amount, ...values }: Values) => ({
    ...movement,
    ...values,
    cents: parseCents(amount) ?? movement.cents,
  });

  const submit = form.handleSubmit((values) =>
    run(() => editMovement(queryClient, movement.id, movementInput(edited(values)))),
  );

  function saveTemplate() {
    const { cents, name, note, ...values } = edited(form.getValues());
    const draft = {
      type: movement.type as TemplateType,
      name: name.trim() || title,
      cents,
      accountId: values.accountId,
      toAccountId: isTransfer ? values.toAccountId : null,
      categoryId: isTransfer ? null : values.categoryId,
      note,
    };
    void navigate(NEW_TEMPLATE_PATH, { state: { draft } satisfies NewTemplateState });
  }

  const nameOf = (id: string | null) => accounts.find((account) => account.id === id)?.name;

  function remove() {
    // El resultado se cuenta en la lista, donde se puede deshacer.
    const isStarted = notice.start({
      key: `remove:${movement.id}`,
      running: "Borrando…",
      done: `Se borró «${title}»`,
      failed: `No se borró «${title}».`,
      run: () => deleteArrived(queryClient, movement.id),
      undo: () => restoreMovement(queryClient, movement),
      showOnNext: true,
    });
    if (isStarted) goBack();
  }

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        <FieldRow label="Nombre" field={register("name")}>
          {(input) => (
            <input
              {...input}
              autoComplete="off"
              maxLength={MAX_NAME_LENGTH}
              placeholder="Opcional"
            />
          )}
        </FieldRow>
        <FieldRow
          label="Monto"
          error={errors.amount?.message}
          field={register("amount", { validate: isAmount })}
        >
          {(input) => <input {...input} inputMode="decimal" autoComplete="off" />}
        </FieldRow>
        {!isTransfer && (
          <Controller
            control={control}
            name="categoryId"
            rules={{
              validate: (id) => isTransfer || id !== "" || "Elige una categoría.",
            }}
            render={({ field }) => (
              <CategoryField
                kind={movement.type === "income" ? "income" : "expense"}
                categories={categories}
                current={movement.categoryId}
                error={errors.categoryId?.message}
                field={field}
              />
            )}
          />
        )}
        <SelectRow
          label={isTransfer ? "Sale de" : "Cuenta"}
          options={activeOptions(accounts, movement.accountId)}
          error={errors.accountId?.message}
          field={register("accountId")}
        />
        {isTransfer && (
          <SelectRow
            label="A dónde va"
            options={activeOptions(accounts, movement.toAccountId)}
            error={errors.toAccountId?.message}
            field={register("toAccountId", {
              validate: (id, values) => id !== values.accountId || "Elige otra cuenta.",
            })}
          />
        )}
        <DateRow
          label="Fecha"
          min={latestAccount(accounts, [accountId, toAccountId])?.openingDate}
          max={max}
          error={errors.date?.message}
          field={register("date", {
            validate: (date, values) => {
              const account = latestAccount(accounts, [values.accountId, values.toAccountId]);
              if (!date) return "Elige una fecha.";
              if (date > latestMovementDate(new Date())) return "Aún no llega ese día.";
              if (!account || date >= account.openingDate) return true;
              const opening = fullDate(account.openingDate, today);
              return `Elige del ${opening} en adelante, cuando empieza la cuenta «${account.name}».`;
            },
          })}
        />
        <FieldRow label="Nota" field={register("note")}>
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
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        secondary={{ label: "Guardar como plantilla", onClick: saveTemplate }}
        destructive={{
          title: `¿Borrar «${title}»?`,
          // Lo guardado, no lo que se esté escribiendo.
          consequence: isTransfer
            ? `Deja de contar en los saldos de «${nameOf(movement.accountId)}» y «${nameOf(movement.toAccountId)}».`
            : `Deja de contar en el saldo de «${nameOf(movement.accountId)}» y en tus sumas.`,
          action: DELETE_LABELS[movement.type],
          onConfirm: remove,
        }}
      />
    </form>
  );
}
