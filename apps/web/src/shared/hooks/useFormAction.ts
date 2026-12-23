import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";
import { ApiError, errorMessage } from "@/core/http/client";

type Options<Values extends FieldValues> = {
  form: Pick<UseFormReturn<Values>, "clearErrors" | "setError">;
  /** De qué campo es cada código de error de la API. Lo demás queda en `root.server`. */
  fieldOf?: Record<string, FieldPath<Values>>;
  onDone?: () => void;
  /** La pantalla sigue ahí al terminar bien: se puede volver a mandar. */
  isRepeatable?: boolean;
};

/**
 * Lo que React Hook Form no hace: una acción a la vez y cada error de la API en su campo. `run` sirve igual
 * dentro de `handleSubmit` que en otro botón, como Archivar.
 */
export function useFormAction<Values extends FieldValues>(options: Options<Values>) {
  const { form, fieldOf = {}, onDone, isRepeatable = false } = options;
  const { mutate, isPending } = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
  });
  // `isPending` llega hasta el siguiente pintado y `handleSubmit` no bloquea: dos toques seguidos pasarían.
  const busy = useRef(false);

  function run(action: () => Promise<unknown>) {
    if (busy.current) return;
    busy.current = true;
    // Una acción que no pasa por `handleSubmit` dejaría a la vista los errores de antes.
    form.clearErrors();
    mutate(action, {
      // Al terminar bien sigue ocupado, salvo que se pueda repetir: ya va de salida y otro toque no debe volver dos veces.
      onSuccess: () => {
        if (isRepeatable) busy.current = false;
        onDone?.();
      },
      onError: (error) => {
        busy.current = false;
        const field = error instanceof ApiError ? fieldOf[error.code] : undefined;
        const message = errorMessage(error);
        if (field) form.setError(field, { type: "server", message }, { shouldFocus: true });
        else form.setError("root.server", { type: "server", message });
      },
    });
  }

  return { isPending, run };
}
