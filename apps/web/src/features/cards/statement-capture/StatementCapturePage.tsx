import { useQueryClient } from "@tanstack/react-query";
import type { CardStatement } from "contract";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Navigate, useNavigate } from "react-router";
import { Pill } from "@/shared/components/Pill";
import { AmountRow } from "@/shared/components/AmountRow";
import { TogglePill } from "@/shared/components/TogglePill";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { useSheet } from "@/shared/hooks/useSheet";
import { fullDate, shortDate } from "@/shared/utils/dates";
import { keypadCents, keypadText } from "@/shared/utils/keypad";
import { formatMoney } from "@/shared/utils/money";
import { captureStatement } from "../api/card-writes.ts";
import type { CardView } from "../api/useCard.ts";
import { cardPath, cardPurchasesPath } from "../card-paths.ts";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { CardTask } from "../components/CardTask.tsx";
import { DueDateSheet } from "./components/DueDateSheet.tsx";
import { MinimumEntry } from "./components/MinimumEntry.tsx";
import { minimumCentsOf, minimumError } from "./minimum-amount.ts";
import { TaskTitle } from "../components/TaskTitle.tsx";

/** Lo que pide el banco en el último corte: capturarlo o corregirlo. */
export function StatementCapturePage() {
  return (
    <CardTask title={(card) => `Corte de «${card}»`}>
      {(view) =>
        view.statement ? (
          <CaptureStatement view={view} statement={view.statement} />
        ) : (
          <Navigate to={cardPath(view.account.id)} replace />
        )
      }
    </CardTask>
  );
}

function CaptureStatement(props: { view: CardView; statement: CardStatement }) {
  const { account, today } = props.view;
  // Si a medianoche hay otro corte, lo tecleado sigue siendo del que se abrió.
  const [date] = useState(props.statement.date);
  const statement = useFrozen(props.statement, props.statement.date !== date);
  const { captured, askedCents, suggestedDueDate } = statement;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const goBack = useGoBack(cardPath(account.id));
  const { sheet, open, close } = useSheet();
  const isDesktop = useIsDesktop();
  // Solo se pregunta de quién es el saldo si puede ser a favor. Nunca se da por hecho.
  const canBeInFavor = askedCents < 0 || (captured?.bankCents ?? 0) < 0;
  const form = useForm({
    defaultValues: {
      amount: captured ? keypadText(Math.abs(captured.bankCents)) : "",
      isInFavor: (captured?.bankCents ?? 0) < 0,
      dueDate: captured?.dueDate ?? suggestedDueDate,
      minimum: keypadText(captured?.minimumCents ?? null),
    },
  });
  const { control, setValue } = form;
  const [amount, isInFavor, dueDate, minimum] = useWatch({
    control,
    name: ["amount", "isInFavor", "dueDate", "minimum"],
  });
  const { isPending, run } = useFormAction({
    form,
    fieldOf: { due_date_before_statement: "dueDate", minimum_over_statement: "minimum" },
  });

  const { errors } = form.formState;
  // Si el banco no pide nada, tampoco hay mínimo. Mientras no se teclea, no se sabe.
  const bankCents = amount === "" ? null : keypadCents(amount);
  const hasMinimum = !isInFavor && bankCents !== 0;
  const minimumCents = minimumCentsOf(minimum);
  const changeMinimum = (next: string) => {
    setValue("minimum", next);
    form.clearErrors("minimum");
  };

  const save = form.handleSubmit((values) => {
    if (values.amount === "") return;
    const cents = keypadCents(values.amount);
    const invalid = hasMinimum && minimumError(values.minimum, cents);
    if (invalid) return form.setError("minimum", { message: invalid });
    run(async () => {
      const saved = await captureStatement(queryClient, { id: account.id, today }, date, {
        bankCents: values.isInFavor ? 0 - cents : cents,
        dueDate: values.dueDate,
        minimumCents: hasMinimum ? minimumCentsOf(values.minimum) : null,
      });
      // Si el banco pide menos, lo siguiente es ver qué compra no había entrado.
      if (saved.captured?.candidates.length) {
        await navigate(cardPurchasesPath(account.id), { replace: true });
      } else goBack();
    });
  });

  if (sheet === "minimum" && !isDesktop) {
    return (
      <MinimumEntry
        value={minimum}
        bankCents={bankCents}
        statementDate={date}
        today={today}
        onSelect={changeMinimum}
        onClose={close}
      />
    );
  }
  const note = `«Pago para no generar intereses» en tu estado de cuenta del ${fullDate(date, today)}`;
  return (
    <>
      <TaskTitle title={`¿Cuánto te pide «${account.name}»?`}>{note}</TaskTitle>
      <AmountEntry
        note={note}
        amount={amount}
        isNegative={isInFavor}
        onChange={(next) => setValue("amount", next)}
        error={errors.root?.server?.message}
        isPending={isPending}
        isEmpty={amount === ""}
        onSubmit={() => {
          // Un error de la API no es de un campo registrado: sin quitarlo, `handleSubmit` no manda.
          form.clearErrors();
          void save();
        }}
      >
        <Pill
          row={{ label: "Fecha límite", value: shortDate(dueDate) }}
          error={errors.dueDate?.message}
          onClick={() => open("dueDate")}
        >{`Paga a más tardar el ${shortDate(dueDate)}`}</Pill>
        {hasMinimum &&
          (isDesktop ? (
            <AmountRow
              isSecondary
              label="Pago mínimo"
              hint="Opcional"
              amount={minimum}
              error={errors.minimum?.message}
              isReadOnly={isPending}
              onChange={changeMinimum}
            />
          ) : (
            <Pill
              row={{ label: "Pago mínimo", value: "" }}
              error={errors.minimum?.message}
              onClick={() => open("minimum")}
            >
              {minimumCents ? `Pago mínimo de ${formatMoney(minimumCents)}` : "Pago mínimo"}
            </Pill>
          ))}
        {canBeInFavor && (
          <TogglePill
            label="Es saldo a mi favor"
            checked={isInFavor}
            onChange={(next) => setValue("isInFavor", next)}
          />
        )}
      </AmountEntry>
      {sheet === "dueDate" && (
        <DueDateSheet
          value={dueDate}
          statementDate={date}
          today={today}
          onSelect={(next) => {
            setValue("dueDate", next);
            form.clearErrors();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
