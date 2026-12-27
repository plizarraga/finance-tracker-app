import { useState } from "react";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { fullDate } from "@/shared/utils/dates";
import { TaskTitle } from "../../components/TaskTitle.tsx";
import { minimumError } from "../minimum-amount.ts";

type Props = {
  /** Lo que ya se había tecleado. */
  value: string;
  /** Lo que pide el banco. `null` si aún no se teclea. */
  bankCents: number | null;
  statementDate: string;
  today: string;
  onSelect: (amount: string) => void;
  onClose: () => void;
};

/** En el teléfono el pago mínimo ocupa la pantalla: es otro monto y usa el mismo teclado. Vacío, se quita. */
export function MinimumEntry(props: Props) {
  const { value, bankCents, statementDate, today, onSelect, onClose } = props;
  const [amount, setAmount] = useState(value);
  const [error, setError] = useState<string>();
  return (
    <>
      <TaskTitle title="¿Cuál es el pago mínimo?">
        {`«Pago mínimo» en tu estado de cuenta del ${fullDate(statementDate, today)}. Es opcional.`}
      </TaskTitle>
      <AmountEntry
        amount={amount}
        onChange={(next) => {
          setAmount(next);
          setError(undefined);
        }}
        error={error}
        isPending={false}
        isEmpty={false}
        submitLabel="Listo"
        onSubmit={() => {
          const invalid = minimumError(amount, bankCents);
          if (invalid) return setError(invalid);
          onSelect(amount);
          onClose();
        }}
      />
    </>
  );
}
