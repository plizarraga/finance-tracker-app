import { shiftStatementDate } from "contract";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { DateRow } from "@/shared/components/DateRow";
import { fullDate } from "@/shared/utils/dates";

type Props = {
  value: string;
  statementDate: string;
  today: string;
  onSelect: (date: string) => void;
  onClose: () => void;
};

export function DueDateSheet({ value, statementDate, today, onSelect, onClose }: Props) {
  // Más allá es un año mal tecleado.
  const max = shiftStatementDate(statementDate, 3);
  const form = useForm({ defaultValues: { date: value } });
  const submit = form.handleSubmit(({ date }) => {
    onSelect(date);
    onClose();
  });
  return (
    <Sheet title="¿Hasta cuándo puedes pagar?" onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <DateRow
          label="Fecha límite"
          min={statementDate}
          max={max}
          error={form.formState.errors.date?.message}
          field={form.register("date", {
            validate: (date) =>
              (date >= statementDate && date <= max) ||
              `Elige una fecha del ${fullDate(statementDate, today)} al ${fullDate(max, today)}.`,
          })}
        />
        <Button type="submit" variant="primary" className="mt-6">
          Listo
        </Button>
      </form>
    </Sheet>
  );
}
