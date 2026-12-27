import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";
import { keypadCents, keypadFrom } from "@/shared/utils/keypad";
import { formatMoney } from "@/shared/utils/money";
import { FieldRow } from "./FieldRow.tsx";

type Props = {
  label: string;
  note?: string | undefined;
  /** Una o dos palabras justo bajo la etiqueta, como «Opcional». */
  hint?: string | undefined;
  /** Tal como se teclea: «845.». */
  amount: string;
  isNegative?: boolean | undefined;
  isReadOnly?: boolean;
  /** Acompaña al dato principal: mide lo que las demás filas y no se enfoca solo. */
  isSecondary?: boolean;
  error?: string | undefined;
  onChange: (amount: string) => void;
};

/**
 * Un monto en su fila, casi siempre el dato principal: un campo que admite lo mismo que `Keypad`. Los miles se separan hasta que se
 * empieza a escribir, y otra vez al salir: mientras se escribe moverían el cursor.
 */
export function AmountRow(props: Props) {
  const {
    label,
    note,
    hint,
    amount,
    isNegative,
    isReadOnly,
    isSecondary = false,
    error,
    onChange,
  } = props;
  const input = useRef<HTMLInputElement>(null);
  /** Dónde queda el cursor cuando lo primero que se escribe quita las comas de los miles. */
  const caret = useRef(0);
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    if (!isSecondary) input.current?.focus({ preventScroll: true });
  }, [isSecondary]);
  useLayoutEffect(() => {
    if (isTyping) input.current?.setSelectionRange(caret.current, caret.current);
  }, [isTyping]);

  const type = ({ value, selectionStart }: HTMLInputElement) => {
    const before = keypadFrom(value.slice(0, selectionStart ?? value.length));
    caret.current = (isNegative ? 2 : 1) + before.length;
    setIsTyping(true);
    onChange(keypadFrom(value));
  };

  const cents = keypadCents(amount);
  const typed = `${isNegative ? "−" : ""}$${amount}`;
  const read = formatMoney(isNegative ? 0 - cents : cents);
  return (
    <FieldRow label={label} note={note} hint={hint} error={error} field={{}}>
      {({ className, ...field }) => (
        <input
          {...field}
          ref={input}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="$0.00"
          readOnly={isReadOnly}
          value={amount && (isTyping ? typed : read)}
          onChange={(event) => type(event.target)}
          // Lo primero que se escribe reemplaza lo que había.
          onFocus={(event) => event.target.select()}
          onBlur={() => setIsTyping(false)}
          className={cn(
            className,
            !isSecondary && "text-xl font-semibold tracking-[-0.5px] text-heading",
            // El aro va por dentro, para no tapar la nota, y sin mover el número de la orilla.
            "-mr-2 pr-2 focus-visible:-outline-offset-2",
          )}
        />
      )}
    </FieldRow>
  );
}
