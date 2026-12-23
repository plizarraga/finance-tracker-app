import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { errorMessage } from "@/core/http/client";

type Props = {
  title: string;
  message: string;
  confirm: string;
  running: string;
  isDisabled?: boolean;
  /** Con `false` no se hizo nada y la hoja sigue abierta. */
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
};

/** Pregunta antes de algo que no borra nada: por eso no va en rojo, como `ConfirmSheet`. Si falla se dice aquí mismo y se puede repetir. */
export function ActionSheet(props: Props) {
  const { title, message, confirm, running, isDisabled, onConfirm, onClose } = props;
  const action = useMutation({
    mutationFn: onConfirm,
    onSuccess: (done) => done !== false && onClose(),
  });
  return (
    <Sheet title={title} subtitle={message} onClose={onClose}>
      {action.error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {errorMessage(action.error)}
        </p>
      )}
      <Button
        variant="primary"
        className="mt-4"
        disabled={isDisabled || action.isPending}
        onClick={() => action.mutate()}
      >
        {action.isPending ? running : confirm}
      </Button>
      <Button variant="text" className="mt-2 w-full text-[17px]" onClick={onClose}>
        Cancelar
      </Button>
    </Sheet>
  );
}
