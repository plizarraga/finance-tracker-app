import { MAX_ASSISTANT_NAME_LENGTH } from "contract";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormError } from "@/shared/components/FormError";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { LeaveGuard } from "../../components/LeaveGuard.tsx";
import { TermRow } from "../../components/TermRow.tsx";
import { DEFAULT_TERM, parseTerm } from "../../utils/term.ts";

export function ConnectForm({ onToken }: { onToken: (token: string) => void }) {
  // Uno por formulario abierto: reintentar no crea otro.
  const [id] = useState(() => crypto.randomUUID());
  const form = useForm({ defaultValues: { name: "", term: DEFAULT_TERM } });
  const { errors } = form.formState;
  const { connect } = useAssistantActions();
  const { isPending, run } = useFormAction({ form, isRepeatable: true });

  const submit = form.handleSubmit(({ name, term }) =>
    // No devuelve el token: lo que devuelve una acción se queda un rato en la caché de TanStack Query.
    run(async () => onToken(await connect(id, name.trim(), parseTerm(term)))),
  );

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        <FieldRow
          label="Nombre"
          note="Para reconocerlo en lo que registre."
          error={errors.name?.message}
          field={form.register("name", {
            validate: (name) => name.trim() !== "" || "Escribe un nombre.",
          })}
        >
          {(input) => (
            <input
              {...input}
              autoComplete="off"
              maxLength={MAX_ASSISTANT_NAME_LENGTH}
              placeholder="Claude, Muse…"
            />
          )}
        </FieldRow>
        <TermRow field={form.register("term")} />
      </Card>
      <p className="mt-4 px-2 text-secondary-foreground">
        Va a poder consultar tus cuentas y movimientos. El permiso para registrar se lo das después,
        si quieres.
      </p>
      <div className="mt-auto pt-4 md:mt-4">
        <FormError message={errors.root?.server?.message} />
        <Button type="submit" variant="primary" disabled={isPending} className="mb-2">
          {isPending ? "Conectando…" : "Conectar"}
        </Button>
      </div>
      {isPending && (
        <LeaveGuard
          title="¿Salir antes de ver el token?"
          consequence="El asistente se está creando y su token solo se ve una vez. Si sales ahora, tendrás que cambiarlo desde la pantalla del asistente."
          action="Salir sin verlo"
        />
      )}
    </form>
  );
}
