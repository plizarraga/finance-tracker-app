import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";
import { keypadCents, keypadFrom } from "@/shared/utils/keypad";
import { formatMoney } from "@/shared/utils/money";
import { FieldRow } from "./FieldRow.tsx";

type Props = {
  label: string;
  note?: string | undefined;
  /** Tal como se teclea: «845.». */
  amount: string;
  isNegative?: boolean | undefined;
  isReadOnly?: boolean;
  onChange: (amount: string) => void;
};

/**
 * El monto cuando es el dato principal: un campo que admite lo mismo que `Keypad`. Los miles se separan hasta que se
 * empieza a escribir, y otra vez al salir: mientras se escribe moverían el cursor.
 */
export function AmountRow({ label, note, amount, isNegative, isReadOnly, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  /** Dónde queda el cursor cuando lo primero que se escribe quita las comas de los miles. */
  const caret = useRef(0);
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => input.current?.focus({ preventScroll: true }), []);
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
    <FieldRow label={label} note={note} field={{}}>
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
            "text-[28px] font-semibold tracking-[-0.5px] text-heading",
            // El aro va por dentro, para no tapar la nota, y sin mover el número de la orilla.
            "-mr-2 pr-2 focus-visible:-outline-offset-2",
          )}
        />
      )}
    </FieldRow>
  );
}
