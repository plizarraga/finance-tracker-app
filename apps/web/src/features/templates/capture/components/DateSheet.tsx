import { addDays, latestMovementDate } from "contract";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { DateRow } from "@/shared/components/DateRow";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { fullDate } from "@/shared/utils/dates";

type Props = {
  today: string;
  /** Vacía es hoy. */
  value: string;
  /** Cuándo empiezan las cuentas: antes, la API no lo acepta. */
  min: string | undefined;
  onSelect: (date: string) => void;
  onClose: () => void;
};

export function DateSheet({ today, value, min, onSelect, onClose }: Props) {
  const yesterday = addDays(today, -1);
  const [max] = useState(() => latestMovementDate(new Date()));
  const form = useForm({ defaultValues: { date: value || today } });
  const options = [{ value: "", label: "Hoy" }];
  if (!min || yesterday >= min) options.push({ value: yesterday, label: "Ayer" });

  // Ni el selector del teléfono ni teclearla avisan cuándo se terminó de elegir: lo dice «Listo».
  const submit = form.handleSubmit(({ date }) => {
    onSelect(date === today ? "" : date);
    onClose();
  });

  return (
    <OptionSheet
      title="¿Cuándo fue?"
      options={options}
      selected={value === today ? "" : value}
      onSelect={onSelect}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <DateRow
          label="Otra fecha"
          min={min}
          max={max}
          error={form.formState.errors.date?.message}
          field={form.register("date", {
            validate: (date) => {
              if (!date) return "Elige una fecha.";
              if (date > max) return "Todavía no llega ese día.";
              // Al teclearla, el año puede quedar a medias, como 0002.
              const first = min ?? "2000-01-01";
              return date >= first || `Elige del ${fullDate(first, today)} en adelante.`;
            },
          })}
        />
        <Button type="submit" variant="primary" className="mt-6">
          Listo
        </Button>
      </form>
    </OptionSheet>
  );
}
