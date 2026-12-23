import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AmountFigure } from "@/shared/components/AmountFigure";
import { Keypad } from "@/shared/components/Keypad";
import { cn } from "@/shared/utils/cn";

type Props = {
  amount: string;
  onChange: (amount: string) => void;
  /** Lo que acompaña al monto, como su fecha. */
  children?: ReactNode;
  error: string | undefined;
  isPending: boolean;
  /** Falta algo: el botón se ve apagado, pero se puede tocar para saber qué. */
  isIncomplete: boolean;
  submitLabel?: string;
  onSubmit: () => void;
};

/** Un monto con su teclado y Guardar abajo. */
export function AmountEntry(props: Props) {
  const { amount, onChange, children, error, isPending, isIncomplete, onSubmit } = props;
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
        <AmountFigure text={amount} />
        {children && (
          <div className="flex max-w-full flex-wrap justify-center gap-2">{children}</div>
        )}
      </div>
      <Keypad amount={amount} onChange={onChange} onEnter={onSubmit} isDisabled={isPending} />
      <div className="mt-4">
        {error && (
          <p role="alert" className="pb-3 text-center text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          variant="primary"
          disabled={isPending}
          aria-disabled={isIncomplete || undefined}
          onClick={onSubmit}
          className={cn(isIncomplete && "border-border bg-segment text-secondary-foreground")}
        >
          {isPending ? "Guardando…" : (props.submitLabel ?? "Guardar")}
        </Button>
      </div>
    </>
  );
}
