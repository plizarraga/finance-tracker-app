import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { cn } from "@/shared/utils/cn";

type Props = {
  title: string;
  onClose: () => void;
  /** Un buscador, fijo arriba de lo que filtra. Con él la hoja mide siempre lo mismo. */
  search?: ReactNode;
  children: ReactNode;
};

/**
 * Una hoja que sube desde abajo. Es un `<dialog>`: el navegador atrapa el foco y lo devuelve al cerrar, y
 * avisa con `cancel` tanto de Escape como del gesto de volver de Android.
 */
export function Sheet({ title, onClose, search, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchSlot = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    const slot = searchSlot.current;
    // Al abrir, el foco va a la primera opción: en el buscador sacaría el teclado del teléfono.
    if (slot) slot.inert = true;
    element?.showModal();
    if (slot) slot.inert = false;
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col justify-end bg-transparent text-foreground backdrop:bg-[rgb(2_5_32/0.32)] open:flex dark:backdrop:bg-[rgb(0_0_0/0.6)]"
    >
      <div
        className={cn(
          "z-10 mx-auto flex max-h-[85dvh] w-full max-w-[480px] animate-sheet flex-col rounded-t-3xl bg-card pt-6",
          search && "h-[85dvh]",
        )}
      >
        <h2
          id={titleId}
          className="mb-2 shrink-0 px-6 text-[22px] leading-tight font-semibold tracking-[-0.3px] text-heading wrap-anywhere"
        >
          {title}
        </h2>
        {search && (
          <div ref={searchSlot} className="shrink-0 px-6 pt-2 pb-3">
            {search}
          </div>
        )}
        <div className="overflow-y-auto overscroll-contain px-6 pb-[max(32px,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 -outline-offset-4"
      />
    </dialog>
  );
}
