import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/shared/utils/cn";

export type Field = {
  label: string;
  /** Vacío, todavía no hay nada puesto. */
  value: string;
  /** Lo que se ve mientras está vacío. */
  placeholder?: string;
  /** Viene en camino: no se dice que está vacío ni qué es. */
  isLoading?: boolean;
  /** Es lo que falta para guardar. */
  isMissing?: boolean;
  /** Por qué no se aceptó. */
  error?: string | undefined;
  onClick: () => void;
};

/**
 * Los datos de un movimiento, de dos en dos. Cada celda mide siempre lo mismo, tenga o no su valor: nada cambia
 * de lugar al llegar uno. Si son impares, la última ocupa su fila entera.
 */
export function FieldGrid({ fields }: { fields: Field[] }) {
  const id = useId();
  const errorId = ({ label }: Field) => `${id}-${label}`;
  return (
    <div className="grid w-full gap-2">
      {/* La línea entre celdas es el fondo, que asoma por la separación. */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-border">
        {fields.map((field) => (
          <FieldCell
            key={field.label}
            field={field}
            errorId={field.error ? errorId(field) : undefined}
          />
        ))}
      </div>
      {fields.map(
        (field) =>
          field.error && (
            <p
              key={field.label}
              id={errorId(field)}
              role="alert"
              className="text-center text-sm text-pretty text-destructive"
            >
              {field.error}
            </p>
          ),
      )}
    </div>
  );
}

function FieldCell({ field, errorId }: { field: Field; errorId: string | undefined }) {
  const { label, value, placeholder = "Elegir", isLoading, isMissing, error, onClick } = field;
  return (
    <div className="min-w-0 bg-card p-1 last:odd:col-span-2">
      <button
        type="button"
        // El valor se corta a la vista, no para el lector de pantalla.
        aria-label={value ? `${label}: ${value}` : label}
        aria-describedby={errorId}
        onClick={onClick}
        className={cn(
          "flex h-12 w-full flex-col justify-center rounded-[18px] border border-transparent px-[11px] text-left transition-opacity active:opacity-55",
          // Por dentro: la card recorta lo que sobresale.
          "focus-visible:-outline-offset-2",
          isMissing && "border-primary",
          error && "border-destructive",
        )}
      >
        <span className="flex items-center gap-1 text-[13px] leading-4 text-muted-foreground">
          {label}
          <ChevronDown aria-hidden className="size-3.5 shrink-0" strokeWidth={1.8} />
        </span>
        <span className="flex h-5 items-center text-[15px] leading-5">
          {isLoading ? (
            <Skeleton className="h-3 w-16" />
          ) : (
            <span
              className={cn(
                "truncate",
                value ? "font-medium" : "text-muted-foreground",
                isMissing && "text-primary",
              )}
            >
              {value || placeholder}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
