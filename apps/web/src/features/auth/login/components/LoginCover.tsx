import { KeyRound } from "lucide-react";
import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/shared/components/FormError";
import { ScreenTitle } from "@/shared/components/ScreenTitle";

type Props = {
  /** Lo que está por enviarse en este teléfono. Vacío si no hay nada. */
  unsent: string;
  error: string | undefined;
  isPending: boolean;
  /** Recibe el foco al regresar de la contraseña: lo que lo tenía ya no está. */
  headingRef: Ref<HTMLHeadingElement>;
  onPasskey: () => void;
  onPassword: () => void;
};

/** Lo primero que se ve sin sesión: una sola acción. En el teléfono, los botones van abajo, al alcance del pulgar. */
export function LoginCover(props: Props) {
  const { unsent, error, isPending, headingRef, onPasskey, onPassword } = props;
  return (
    <>
      <title>Inicia sesión · Finanzas</title>
      <div className="my-auto flex flex-col items-center py-4 text-center md:my-0 md:pt-0">
        {/* El mismo archivo que el ícono de la app. Sin texto: el nombre está abajo. */}
        <img src="/icon.svg" alt="" width={88} height={88} />
        <ScreenTitle ref={headingRef} tabIndex={-1} className="mt-4 outline-none">
          Finanzas
        </ScreenTitle>
        <p className="mt-2 max-w-[300px] text-balance text-secondary-foreground">
          Con Face ID, tu huella o el código de tu dispositivo.
        </p>
      </div>
      {unsent && <p className="px-2 text-pretty text-secondary-foreground">{unsent}</p>}
      <FormError message={error} />
      <Button type="button" variant="primary" disabled={isPending} onClick={onPasskey}>
        {isPending ? (
          "Entrando…"
        ) : (
          <>
            <KeyRound aria-hidden className="size-[22px]" strokeWidth={1.8} />
            Entrar con passkey
          </>
        )}
      </Button>
      <Button
        type="button"
        variant="text"
        className="mt-2 w-full"
        disabled={isPending}
        onClick={onPassword}
      >
        Entrar con contraseña
      </Button>
    </>
  );
}
