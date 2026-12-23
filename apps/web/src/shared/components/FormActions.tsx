import { Button } from "@/components/ui/button";
import { FormError } from "./FormError.tsx";

type Props = {
  error: string | undefined;
  isPending: boolean;
  /** Archivar o restaurar. Lo nuevo no lo lleva. */
  secondary?: { label: string; onClick: () => void } | undefined;
};

/** El pie de un formulario: su error, Guardar y, debajo, la acción secundaria. */
export function FormActions({ error, isPending, secondary }: Props) {
  return (
    <div className="mt-auto pt-4 md:mt-4">
      <FormError message={error} />
      <Button type="submit" variant="primary" disabled={isPending}>
        {isPending ? "Guardando…" : "Guardar"}
      </Button>
      {secondary && (
        <Button
          variant="text"
          type="button"
          className="mt-2 w-full text-[17px]"
          disabled={isPending}
          onClick={secondary.onClick}
        >
          {secondary.label}
        </Button>
      )}
    </div>
  );
}
