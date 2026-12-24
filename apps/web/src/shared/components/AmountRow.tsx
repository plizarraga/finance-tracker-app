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
 * El monto cuando es el dato principal: un campo que admite lo mismo que `Keypad`. Los miles se separan al salir:
 * mientras se escribe moverían el cursor.
 */
export function AmountRow({ label, note, amount, isNegative, isReadOnly, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  // Al entrar cambia lo que dice el campo: se selecciona ya cambiado, y lo primero que se escribe lo reemplaza.
  useLayoutEffect(() => {
    if (isFocused) input.current?.select();
  }, [isFocused]);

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
          value={amount && (isFocused ? typed : read)}
          onChange={(event) => onChange(keypadFrom(event.target.value))}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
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
