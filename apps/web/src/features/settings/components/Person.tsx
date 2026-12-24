import { Camera, Trash2 } from "lucide-react";
import { useId, useRef } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/core/http/client";
import { useUserName } from "@/features/auth/api/session.queries";
import { UserCircle } from "@/features/auth/components/UserCircle";
import { useChangePhoto, usePhoto } from "@/features/profile/api/photo.queries";
import { PHOTO_FILES, PhotoError } from "@/features/profile/prepare-photo";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { SheetAction } from "@/shared/components/SheetAction";
import { useSheet } from "@/shared/hooks/useSheet";

const MENU = "photo";
const REMOVE = "remove-photo";

const messageOf = (error: unknown) =>
  error instanceof PhotoError ? error.message : errorMessage(error);

/** De quién es la sesión. Su nombre tiene su lugar desde antes de llegar, para que las filas no se muevan. */
export function Person() {
  const name = useUserName();
  const errorId = useId();
  const change = useChangePhoto();
  const { sheet, open, close, closeThen } = useSheet();
  return (
    <div className="flex flex-col items-center gap-3 pt-4">
      <button
        type="button"
        aria-label="Foto de perfil"
        aria-haspopup="dialog"
        aria-describedby={change.error ? errorId : undefined}
        className="relative rounded-full transition-opacity active:opacity-55 disabled:opacity-55"
        disabled={change.isPending}
        onClick={() => open(MENU)}
      >
        <UserCircle size="page" />
        {/* Dice que la foto se puede tocar para cambiarla. */}
        <span className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full border-2 border-background bg-primary text-card">
          <Camera aria-hidden className="size-4" strokeWidth={2} />
        </span>
      </button>
      {name === undefined ? (
        <Skeleton className="h-7 w-36" />
      ) : (
        <p className="min-h-7 max-w-full px-2 text-center text-xl leading-7 font-semibold text-heading wrap-anywhere">
          {name}
        </p>
      )}
      {change.error && (
        <p id={errorId} role="alert" className="px-2 text-center text-sm text-destructive">
          {messageOf(change.error)}
        </p>
      )}
      {sheet === MENU && (
        <PhotoSheet
          onChoose={(file) => closeThen(() => change.mutate(file))}
          onRemove={() => open(REMOVE, { replace: true })}
          onClose={close}
        />
      )}
      {sheet === REMOVE && (
        <ConfirmSheet
          title="¿Quitar la foto?"
          consequence="En su lugar se van a ver tus iniciales."
          action="Quitar foto"
          onConfirm={() => closeThen(() => change.mutate(null))}
          onClose={close}
        />
      )}
    </div>
  );
}

type PhotoSheetProps = {
  onChoose: (file: File) => void;
  /** Pregunta si se quita. */
  onRemove: () => void;
  onClose: () => void;
};

function PhotoSheet({ onChoose, onRemove, onClose }: PhotoSheetProps) {
  const input = useRef<HTMLInputElement>(null);
  const photo = usePhoto();
  return (
    <Sheet title="Foto de perfil" onClose={onClose}>
      <SheetAction label="Elegir foto" onClick={() => input.current?.click()} />
      {photo && <SheetAction label="Quitar foto" destructiveIcon={Trash2} onClick={onRemove} />}
      {/* Va dentro de la hoja, que sigue abierta mientras se elige: lo de afuera no se puede tocar. */}
      <input
        ref={input}
        type="file"
        accept={PHOTO_FILES}
        aria-label="Archivo de la foto"
        hidden
        onChange={({ target }) => {
          const file = target.files?.[0];
          if (file) onChoose(file);
        }}
      />
    </Sheet>
  );
}
