import { type ReactNode, useId } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { cn } from "@/shared/utils/cn";
import { Label } from "@/components/ui/label";

type InputProps = UseFormRegisterReturn & {
  id: string;
  className: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

type Props = {
  label: string;
  note?: string | undefined;
  error?: string | undefined;
  /** Lo que devuelve `register`. Llega al campo junto con lo que lo une a su etiqueta y a su error. */
  field: UseFormRegisterReturn;
  children: (input: InputProps) => ReactNode;
};

/** Un campo en una fila: a la izquierda qué es, a la derecha lo escrito y debajo su nota o su error. */
export function FieldRow({ label, note, error, field, children }: Props) {
  const id = useId();
  const help = error ?? note;
  return (
    <div className={cn("border-b", error && "border-destructive")}>
      <div className="flex min-h-[63px] items-center gap-4">
        <Label
          htmlFor={id}
          className="flex min-h-12 min-w-12 shrink-0 items-center text-[17px] text-secondary-foreground"
        >
          {label}
        </Label>
        {children({
          ...field,
          id,
          // Letra de 17 px: con menos de 16, iOS acerca la página al enfocar el campo.
          className:
            "h-12 min-w-0 flex-1 rounded-lg bg-transparent text-right text-[17px] font-medium text-foreground placeholder:text-muted-foreground",
          "aria-invalid": error ? true : undefined,
          "aria-describedby": help ? `${id}-help` : undefined,
        })}
      </div>
      {help && (
        <p
          id={`${id}-help`}
          role={error ? "alert" : undefined}
          className={cn(
            "pb-3 text-sm",
            // El aro de foco del campo sobresale: el error le deja lugar.
            error ? "pt-0.5 text-destructive" : "-mt-1.5 text-muted-foreground",
          )}
        >
          {help}
        </p>
      )}
    </div>
  );
}
