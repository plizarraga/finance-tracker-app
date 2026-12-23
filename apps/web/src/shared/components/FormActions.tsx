import { Button } from "@/components/ui/button";
import { useSheet } from "@/shared/hooks/useSheet";
import { type Confirmation, ConfirmSheet } from "./ConfirmSheet.tsx";
import { FormError } from "./FormError.tsx";

type Props = {
  error: string | undefined;
  isPending: boolean;
  secondary?: { label: string; onClick: () => void } | undefined;
  /** Borrar o archivar: va al final, en rojo, y pregunta antes. Lo nuevo no lo lleva. */
  destructive?: Confirmation | undefined;
};

const SHEET = "confirm";
const SECONDARY = "w-full text-[17px]";

/** El pie de un formulario: su error, Guardar y, debajo, lo demás que se puede hacer. */
export function FormActions({ error, isPending, secondary, destructive }: Props) {
  const { sheet, open, close, closeThen } = useSheet();
  return (
    <div className="mt-auto pt-4 md:mt-4">
      <FormError message={error} />
      <Button type="submit" variant="primary" disabled={isPending} className="mb-2">
        {isPending ? "Guardando…" : "Guardar"}
      </Button>
      {secondary && (
        <Button
          variant="text"
          type="button"
          className={SECONDARY}
          disabled={isPending}
          onClick={secondary.onClick}
        >
          {secondary.label}
        </Button>
      )}
      {destructive && (
        <Button
          variant="text"
          type="button"
          aria-haspopup="dialog"
          className={`${SECONDARY} text-destructive`}
          disabled={isPending}
          onClick={() => open(SHEET)}
        >
          {destructive.action}
        </Button>
      )}
      {destructive && sheet === SHEET && (
        <ConfirmSheet
          {...destructive}
          onConfirm={() => closeThen(destructive.onConfirm)}
          onClose={close}
        />
      )}
    </div>
  );
}
