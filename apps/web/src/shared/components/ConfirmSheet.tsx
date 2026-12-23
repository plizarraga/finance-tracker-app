import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

export type Confirmation = {
  /** «¿Borrar «Despensa»?» */
  title: string;
  /** Qué cambia de verdad al hacerlo, en una línea. */
  consequence: string;
  /** El botón rojo, con su verbo: «Borrar gasto». */
  action: string;
  /** En la hoja, con `closeThen`: así se hace una sola vez y con la hoja ya cerrada. */
  onConfirm: () => void;
};

type Props = Confirmation & { onClose: () => void };

/** `showModal` enfoca lo que lleva este atributo, y React no lo escribe con `autoFocus`. */
const focusOnOpen = (button: HTMLButtonElement | null) => button?.setAttribute("autofocus", "");

/** Pregunta antes de borrar o archivar. Al abrir, el foco está en Cancelar. */
export function ConfirmSheet({ title, consequence, action, onConfirm, onClose }: Props) {
  return (
    <Sheet title={title} subtitle={consequence} onClose={onClose}>
      <Button type="button" variant="destructive" className="mt-4" onClick={onConfirm}>
        {action}
      </Button>
      <Button
        ref={focusOnOpen}
        type="button"
        variant="text"
        className="mt-2 w-full text-[17px]"
        onClick={onClose}
      >
        Cancelar
      </Button>
    </Sheet>
  );
}
