import { type ReactNode, useId } from "react";
import { cn } from "@/shared/utils/cn";
import { Label } from "@/components/ui/label";

type InputProps<Field> = Field & {
  id: string;
  className: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

type Props<Field> = {
  label: string;
  note?: string | undefined;
  /** Una o dos palabras justo bajo la etiqueta, como «Opcional». La fila no crece. */
  hint?: string | undefined;
  error?: string | undefined;
  /** Lo que devuelve `register` o da `Controller`. Llega al campo junto con lo que lo une a su etiqueta y a su error. */
  field: Field;
  children: (input: InputProps<Field>) => ReactNode;
};

/** Un campo en una fila: a la izquierda qué es, a la derecha lo escrito y debajo su nota o su error. */
export function FieldRow<Field extends object>(props: Props<Field>) {
  const { label, note, hint, error, field, children } = props;
  const id = useId();
  const help = error ?? note;
  const describedBy = [hint && !error && `${id}-hint`, help && `${id}-help`]
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <div className="flex min-h-16 items-center gap-4 max-[359px]:gap-2">
        <div className="shrink-0">
          <Label
            htmlFor={id}
            className={cn(
              "flex min-h-12 min-w-12 text-base text-secondary-foreground",
              // Con `hint`, la etiqueta también lo cubre por debajo: así se toca en 48 px y la fila no crece.
              hint ? "items-start pt-0.5" : "items-center",
            )}
          >
            {label}
          </Label>
          {hint && (
            <p
              id={`${id}-hint`}
              className="pointer-events-none -mt-5.5 pb-0.5 text-sm text-muted-foreground"
            >
              {hint}
            </p>
          )}
        </div>
        {children({
          ...field,
          id,
          // Letra de 17 px: con menos de 16, iOS acerca la página al enfocar el campo.
          className:
            "h-12 min-w-0 flex-1 rounded-lg bg-transparent text-right text-base font-medium text-foreground placeholder:text-muted-foreground",
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy || undefined,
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
