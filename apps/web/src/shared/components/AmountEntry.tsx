import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AmountFigure } from "@/shared/components/AmountFigure";
import { Keypad } from "@/shared/components/Keypad";
import { cn } from "@/shared/utils/cn";

type Props = {
  /** Tal como se teclea: «845.». */
  amount: string;
  isNegative?: boolean;
  onChange: (amount: string) => void;
  /** Lo que acompaña al monto, como su fecha. */
  children?: ReactNode;
  /** Lo que lo acompaña cuando son varios datos: ocupa todo el ancho. */
  fields?: ReactNode;
  notes?: string[];
  /** Lo que no es de un solo campo. */
  error: string | undefined;
  isPending: boolean;
  /** Todavía no hay un monto que guardar. */
  isEmpty: boolean;
  /** Ya hay monto y falta elegir algo: es lo que dice el botón, y tocarlo lo abre. */
  missingLabel?: string | undefined;
  submitLabel?: string;
  pendingLabel?: string;
  onSubmit: () => void;
};

/** Un monto con su teclado y Guardar abajo. */
export function AmountEntry(props: Props) {
  const { amount, isNegative, onChange, children, fields, notes = [], error, onSubmit } = props;
  const { isPending, isEmpty, missingLabel } = props;
  const { submitLabel = "Guardar", pendingLabel = "Guardando…" } = props;
  return (
    <>
      <div
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-6 py-4",
          // En una pantalla baja se junta, como las teclas, para que Guardar quede a la vista.
          fields && "gap-[clamp(12px,2.8dvh,24px)] py-[clamp(8px,1.9dvh,16px)]",
        )}
      >
        <AmountFigure text={amount} isNegative={isNegative} />
        {children && (
          <div className="flex max-w-full flex-wrap justify-center gap-2">{children}</div>
        )}
        {fields}
        {notes.map((note) => (
          <p key={note} className="-mt-2 text-center text-sm text-secondary-foreground">
            {note}
          </p>
        ))}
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
          aria-disabled={isEmpty || undefined}
          onClick={onSubmit}
          className={cn(
            (isEmpty || missingLabel) && "border-border bg-segment text-secondary-foreground",
          )}
        >
          {isPending ? pendingLabel : (missingLabel ?? submitLabel)}
        </Button>
      </div>
    </>
  );
}
