import { MAX_ASSISTANT_NAME_LENGTH } from "contract";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormError } from "@/shared/components/FormError";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { LeaveGuard } from "./LeaveGuard.tsx";

export function ConnectForm({ onToken }: { onToken: (token: string) => void }) {
  // Uno por formulario abierto: reintentar no crea otro.
  const [id, setId] = useState(() => crypto.randomUUID());
  /** El que un intento anterior creó sin que llegara su token. */
  const [lostId, setLostId] = useState<string>();
  const form = useForm({ defaultValues: { name: "Claude" } });
  const { errors } = form.formState;
  const { connect, disconnect } = useAssistantActions();
  const { isPending, run } = useFormAction({ form, isRepeatable: true });

  // No devuelve el token: lo que devuelve una acción se queda un rato en la caché de TanStack Query.
  const create = async (name: string) => {
    const token = await connect(id, name.trim());
    if (token) return onToken(token);
    setLostId(id);
    setId(crypto.randomUUID());
  };
  const submit = form.handleSubmit(({ name }) =>
    run(async () => {
      if (lostId) await disconnect(lostId);
      await create(name);
    }),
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
          {(input) => <input {...input} autoComplete="off" maxLength={MAX_ASSISTANT_NAME_LENGTH} />}
        </FieldRow>
      </Card>
      <p className="mt-4 px-2 text-secondary-foreground">
        Va a poder consultar tus cuentas y movimientos. El permiso para registrar se lo das después,
        si quieres.
      </p>
      {lostId && (
        <p role="alert" className="mt-4 rounded-card bg-card p-4">
          El asistente sí se creó, pero la respuesta no llegó y su token ya no se puede ver.
          Desconéctalo y crea otro en su lugar.
        </p>
      )}
      <div className="mt-auto pt-4 md:mt-4">
        <FormError message={errors.root?.server?.message} />
        <Button type="submit" variant="primary" disabled={isPending} className="mb-2">
          {isPending ? "Conectando…" : lostId ? "Desconectarlo y crear otro" : "Conectar"}
        </Button>
      </div>
      {isPending && (
        <LeaveGuard
          title="¿Salir antes de ver el token?"
          consequence="El asistente se está creando y su token solo se ve una vez. Si sales ahora, tendrás que desconectarlo y crear otro."
          action="Salir sin verlo"
        />
      )}
    </form>
  );
}
