import { useMutation } from "@tanstack/react-query";
import { parseCents } from "contract";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/core/http/client";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { FormError } from "@/shared/components/FormError";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { cn } from "@/shared/utils/cn";
import { keypadCents } from "@/shared/utils/keypad";
import { amountText, formatMoney } from "@/shared/utils/money";
import { StepHeading } from "./StepHeading.tsx";

type Props = {
  question: string;
  note: string | undefined;
  answeredCents: number | null;
  /** Se respondió otro día. */
  isOld: boolean;
  canBeNegative: boolean;
  onAnswer: (cents: number) => Promise<unknown>;
  /** Qué resultó: se lee en voz alta al cambiar. */
  verdict: ReactNode;
  children: ReactNode;
};

/** Cuánto hay: con el teclado de la app en el teléfono, en un campo en la computadora. */
export function AmountAnswer(props: Props) {
  const { question, note, answeredCents, isOld, canBeNegative, onAnswer } = props;
  const isWide = useMediaQuery("(min-width: 641px)");
  const [isAskingAgain, setIsAskingAgain] = useState(false);
  const headingId = useId();
  const errorId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { control, register, handleSubmit, setValue, setError, setFocus, reset, formState } =
    useForm({ defaultValues: { amount: amountText(answeredCents), typed: "", isNegative: false } });
  const { amount, typed, isNegative } = useWatch({ control }) as {
    amount: string;
    typed: string;
    isNegative: boolean;
  };
  const answer = useMutation({ mutationFn: onAnswer });

  // Al cambiar de cuenta se sigue en lo que toca: el campo, o la pregunta si se responde con el teclado.
  useEffect(() => {
    if (isWide) setFocus("amount");
    else heading.current?.focus({ preventScroll: true });
  }, [isWide, setFocus]);

  // Repetir la misma respuesta no cambia nada: aquí no hace falta cuidar el doble toque.
  const save = (cents: number) =>
    answer.mutate(cents, {
      onSuccess: () => {
        setIsAskingAgain(false);
        setValue("amount", amountText(cents));
        if (!isWide) heading.current?.focus({ preventScroll: true });
      },
    });

  const submitField = (values: { amount: string }) => {
    const cents = parseCents(values.amount);
    if (cents !== null) return save(cents);
    const message = "Escribe una cantidad, como 1,250.50.";
    setError("amount", { message }, { shouldFocus: true });
  };
  const submitKeypad = () => {
    const cents = keypadCents(typed);
    if (typed !== "") save(isNegative ? 0 - cents : cents);
  };

  function askAgain() {
    reset({ amount: "", typed: "", isNegative: false });
    setIsAskingAgain(true);
    if (isWide) setFocus("amount");
  }

  const isAnswered = answeredCents !== null && !isAskingAgain && !answer.isPending;
  // Con otro monto escrito, el resultado de antes ya no habla de lo que se ve.
  const showsResult = isAnswered && (!isWide || parseCents(amount) === answeredCents);
  const serverError = answer.error ? errorMessage(answer.error) : undefined;
  const fieldError = formState.errors.amount?.message;

  function entry() {
    if (isWide) {
      return (
        <form
          noValidate
          onSubmit={(event) => void handleSubmit(submitField)(event)}
          className="mt-5"
        >
          <div className="relative">
            <span
              aria-hidden
              className="absolute inset-y-0 left-6 flex items-center text-[40px] font-semibold tracking-[-0.03em] text-heading"
            >
              $
            </span>
            <Input
              {...register("amount")}
              aria-labelledby={headingId}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? errorId : undefined}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className="h-20 rounded-2xl border-primary pr-6 pl-[54px] text-[40px] font-semibold tracking-[-0.03em] text-heading placeholder:text-muted-foreground"
            />
          </div>
          {fieldError && (
            <p id={errorId} role="alert" className="mt-2 text-sm text-destructive">
              {fieldError}
            </p>
          )}
          {!showsResult && (
            <div className="mt-6">
              <FormError message={serverError} />
              <Button type="submit" variant="primary" disabled={answer.isPending} className="w-80">
                {answer.isPending ? "Comprobando…" : "Comprobar"}
              </Button>
            </div>
          )}
          {showsResult && isOld && (
            <Button type="button" className="mt-4" onClick={askAgain}>
              Actualizar
            </Button>
          )}
        </form>
      );
    }
    if (!showsResult) {
      return (
        <AmountEntry
          amount={typed}
          isNegative={isNegative}
          onChange={(next) => setValue("typed", next)}
          error={serverError}
          isPending={answer.isPending}
          isEmpty={typed === ""}
          submitLabel="Comprobar"
          onSubmit={submitKeypad}
        >
          {canBeNegative && (
            <Button
              aria-pressed={isNegative}
              onClick={() => setValue("isNegative", !isNegative)}
              className={cn(isNegative && "border-primary bg-primary-soft text-primary")}
            >
              Está en negativo
            </Button>
          )}
        </AmountEntry>
      );
    }
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-[min(40px,10vw)] font-semibold tracking-[-0.03em] text-heading">
          {formatMoney(answeredCents)}
        </p>
        <Button onClick={askAgain}>{isOld ? "Actualizar" : "Cambiar"}</Button>
      </div>
    );
  }

  return (
    <>
      <StepHeading id={headingId} ref={heading}>
        {question}
      </StepHeading>
      {note && <p className="mt-1.5 leading-[1.4] text-secondary-foreground">{note}</p>}
      {entry()}
      <div aria-live="polite">{showsResult && props.verdict}</div>
      {showsResult && props.children}
    </>
  );
}
