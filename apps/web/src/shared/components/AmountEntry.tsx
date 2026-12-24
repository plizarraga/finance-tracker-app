import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AmountFigure } from "@/shared/components/AmountFigure";
import { AmountRow } from "@/shared/components/AmountRow";
import { Card } from "@/shared/components/Card";
import { FormFooter } from "@/shared/components/FormFooter";
import { Keypad } from "@/shared/components/Keypad";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { cn } from "@/shared/utils/cn";

type Props = {
  /** Qué monto es y de dónde sale: en la computadora van en su fila. En el teléfono ya lo dice el título. */
  label?: string;
  note?: string;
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

/** Un monto, lo que lo acompaña y Guardar. En el teléfono se teclea en pantalla; en la computadora es un formulario. */
export const AmountEntry = (props: Props) =>
  useIsDesktop() ? <AmountForm {...props} /> : <AmountKeypad {...props} />;

function AmountForm(props: Props) {
  const { label = "Monto", note, amount, isNegative, onChange, onSubmit } = props;
  const { children, fields, notes = [], error, isPending } = props;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="mt-3"
    >
      <Card>
        <AmountRow
          label={label}
          note={note}
          amount={amount}
          isNegative={isNegative}
          isReadOnly={isPending}
          onChange={onChange}
        />
        {fields}
        {children}
      </Card>
      {notes.map((text) => (
        <p key={text} className="mt-3 px-2 text-sm text-secondary-foreground">
          {text}
        </p>
      ))}
      <FormFooter error={error}>
        <SubmitButton {...props} type="submit" />
      </FormFooter>
    </form>
  );
}

function AmountKeypad(props: Props) {
  const { amount, isNegative, onChange, children, fields, notes = [], error, onSubmit } = props;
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
      <Keypad amount={amount} onChange={onChange} onEnter={onSubmit} isDisabled={props.isPending} />
      <div className="mt-4">
        {error && (
          <p role="alert" className="pb-3 text-center text-sm text-destructive">
            {error}
          </p>
        )}
        <SubmitButton {...props} type="button" onClick={onSubmit} />
      </div>
    </>
  );
}

type SubmitProps = Props & { type: "submit" | "button"; onClick?: () => void };

function SubmitButton(props: SubmitProps) {
  const { type, onClick, isPending, isEmpty, missingLabel } = props;
  const { submitLabel = "Guardar", pendingLabel = "Guardando…" } = props;
  return (
    <Button
      type={type}
      variant="primary"
      disabled={isPending}
      aria-disabled={isEmpty || undefined}
      onClick={onClick}
      className={cn(
        (isEmpty || missingLabel) && "border-border bg-segment text-secondary-foreground",
      )}
    >
      {isPending ? pendingLabel : (missingLabel ?? submitLabel)}
    </Button>
  );
}
