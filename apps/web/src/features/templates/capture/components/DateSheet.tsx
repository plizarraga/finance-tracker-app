import { addDays, latestMovementDate } from "contract";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { OptionSheet } from "@/shared/components/OptionSheet";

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
  const options = [{ value: "", label: "Hoy" }];
  if (!min || yesterday >= min) options.push({ value: yesterday, label: "Ayer" });
  return (
    <OptionSheet
      title="¿Cuándo fue?"
      options={options}
      selected={value === today ? "" : value}
      onSelect={onSelect}
      onClose={onClose}
    >
      <div className="relative flex min-h-14 items-center justify-between font-medium has-active:opacity-55">
        <span aria-hidden>Otra fecha</span>
        <ChevronRight aria-hidden className="size-[18px] text-muted-foreground" strokeWidth={1.8} />
        {/* El campo del sistema cubre la fila, transparente: tocarla abre su selector. */}
        <input
          type="date"
          aria-label="Otra fecha"
          min={min}
          max={max}
          defaultValue={value || today}
          onClick={(event) => {
            // En la computadora solo el icono lo abriría. Hay navegadores que no lo tienen o no lo dejan.
            try {
              event.currentTarget.showPicker();
            } catch {}
          }}
          onChange={({ target: { value: date } }) => {
            // Al teclearla pasa por años a medias, como 0002.
            if (!date || date > max || date < (min ?? "2000")) return;
            onSelect(date);
            onClose();
          }}
          className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
        />
      </div>
    </OptionSheet>
  );
}
