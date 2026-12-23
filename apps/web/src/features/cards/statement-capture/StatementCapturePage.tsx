import { useQueryClient } from "@tanstack/react-query";
import type { CardStatement } from "contract";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Navigate, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Pill } from "@/shared/components/Pill";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useSheet } from "@/shared/hooks/useSheet";
import { cn } from "@/shared/utils/cn";
import { fullDate, shortDate } from "@/shared/utils/dates";
import { keypadCents, keypadText } from "@/shared/utils/keypad";
import { captureStatement } from "../api/card-writes.ts";
import type { CardView } from "../api/useCard.ts";
import { cardPath, cardPurchasesPath } from "../card-paths.ts";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { CardTask } from "../components/CardTask.tsx";
import { DueDateSheet } from "./components/DueDateSheet.tsx";
import { TaskTitle } from "../components/TaskTitle.tsx";

/** Lo que pide el banco en el último corte: capturarlo o corregirlo. */
export function StatementCapturePage() {
  return (
    <CardTask>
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
  // Solo se pregunta de quién es el saldo si puede ser a favor. Nunca se da por hecho.
  const canBeInFavor = askedCents < 0 || (captured?.bankCents ?? 0) < 0;
  const form = useForm({
    defaultValues: {
      amount: captured ? keypadText(Math.abs(captured.bankCents)) : "",
      isInFavor: (captured?.bankCents ?? 0) < 0,
      dueDate: captured?.dueDate ?? suggestedDueDate,
    },
  });
  const { control, setValue } = form;
  const [amount, isInFavor, dueDate] = useWatch({
    control,
    name: ["amount", "isInFavor", "dueDate"],
  });
  const { isPending, run } = useFormAction({
    form,
    fieldOf: { due_date_before_statement: "dueDate" },
  });

  const { errors } = form.formState;

  const save = form.handleSubmit((values) => {
    if (values.amount === "") return;
    const cents = keypadCents(values.amount);
    run(async () => {
      const saved = await captureStatement(queryClient, { id: account.id, today }, date, {
        bankCents: values.isInFavor ? 0 - cents : cents,
        dueDate: values.dueDate,
      });
      // Si el banco pide menos, lo siguiente es ver qué compra no había entrado.
      if (saved.captured?.candidates.length) {
        await navigate(cardPurchasesPath(account.id), { replace: true });
      } else goBack();
    });
  });

  return (
    <>
      <TaskTitle title={`¿Cuánto te pide ${account.name}?`}>
        {`«Pago para no generar intereses» en tu estado de cuenta del ${fullDate(date, today)}`}
      </TaskTitle>
      <AmountEntry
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
          error={errors.dueDate?.message}
          onClick={() => open("dueDate")}
        >{`Paga antes del ${shortDate(dueDate)}`}</Pill>
        {canBeInFavor && (
          <Button
            aria-pressed={isInFavor}
            onClick={() => setValue("isInFavor", !isInFavor)}
            className={cn(isInFavor && "border-primary bg-primary-soft text-primary")}
          >
            Es saldo a mi favor
          </Button>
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
