import { useMutation } from "@tanstack/react-query";
import { type RefObject, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/core/http/client";

export type FormErrors<Field extends string> = Partial<Record<Field | "form", string>>;

type Options<Field extends string> = {
  form: RefObject<HTMLFormElement | null>;
  /** De qué campo es cada código de error de la API. Lo demás es del formulario. */
  fieldOf: Record<string, Field>;
  onDone: () => void;
};

/** Lo que hace un formulario: una acción a la vez, y cada error junto al campo que lo causa. */
export function useFormAction<Field extends string>({ form, fieldOf, onDone }: Options<Field>) {
  const [errors, setErrors] = useState<FormErrors<Field>>({});
  const { mutate, isPending } = useMutation({
    mutationFn: (action: () => Promise<void>) => action(),
  });
  // `isPending` llega hasta el siguiente pintado: dos toques seguidos pasarían.
  const busy = useRef(false);
  const rejected = useRef(false);

  // Lleva al primer campo con error, que puede haber quedado fuera de la vista.
  useEffect(() => {
    if (!rejected.current) return;
    rejected.current = false;
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors, form]);

  function reject(next: FormErrors<Field>) {
    rejected.current = true;
    setErrors(next);
  }

  function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setErrors({});
    mutate(action, {
      // Al terminar bien sigue ocupado: ya va de salida y otro toque no debe volver dos veces.
      onSuccess: onDone,
      onError: (error) => {
        busy.current = false;
        const field = error instanceof ApiError ? fieldOf[error.code] : undefined;
        reject({ [field ?? "form"]: errorMessage(error) } as FormErrors<Field>);
      },
    });
  }

  const clearError = (field: Field) => setErrors((now) => ({ ...now, [field]: undefined }));

  return { errors, isPending, run, reject, clearError };
}
