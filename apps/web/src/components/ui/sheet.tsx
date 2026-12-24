import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { useSwipeDown } from "@/shared/hooks/useSwipeDown";
import { cn } from "@/shared/utils/cn";

type Props = {
  title: string;
  subtitle?: string | undefined;
  onClose: () => void;
  /** Un buscador, fijo arriba de lo que filtra. Con él la hoja mide siempre lo mismo. */
  search?: ReactNode;
  children: ReactNode;
};

/**
 * Una hoja que sube desde abajo. Es un `<dialog>`: el navegador atrapa el foco y lo devuelve al cerrar, y
 * avisa con `cancel` tanto de Escape como del gesto de volver de Android. También se cierra deslizándola.
 */
export function Sheet({ title, subtitle, onClose, search, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchSlot = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useSwipeDown(panel, content, onClose);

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
      aria-describedby={subtitle ? `${titleId}-subtitle` : undefined}
      onCancel={(event) => {
        // Cerrar el selector de archivos de un campo de la hoja también avisa con `cancel`, y ese aviso sube hasta aquí.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh border-0 max-h-none w-full max-w-none flex-col justify-end bg-transparent text-foreground backdrop:bg-[rgb(8_10_22/0.5)] backdrop:backdrop-blur-[6px] open:flex dark:backdrop:bg-[rgb(0_0_0/0.62)]"
    >
      <div
        ref={panel}
        className={cn(
          "z-10 mx-auto flex max-h-[85dvh] w-full max-w-[480px] animate-sheet flex-col rounded-t-[28px] bg-card pt-2.5 transition-transform duration-200",
          search && "h-[85dvh]",
        )}
      >
        <div className="shrink-0 px-6 pb-2">
          <div
            aria-hidden
            className="mx-auto mb-4.5 h-[5px] w-10 rounded-full bg-muted-foreground/40"
          />
          <h2
            id={titleId}
            className="text-[22px] leading-tight font-semibold tracking-[-0.3px] text-heading wrap-anywhere"
          >
            {title}
          </h2>
          {subtitle && (
            <p id={`${titleId}-subtitle`} className="mt-1 text-[15px] text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
        {search && (
          <div ref={searchSlot} className="shrink-0 px-6 pt-2 pb-3">
            {search}
          </div>
        )}
        <div
          ref={content}
          className="overflow-y-auto overscroll-contain px-6 pb-[max(32px,env(safe-area-inset-bottom))]"
        >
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
