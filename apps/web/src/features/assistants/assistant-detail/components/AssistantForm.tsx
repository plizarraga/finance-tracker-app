import { type Assistant, MAX_ASSISTANT_NAME_LENGTH } from "contract";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { NavRow } from "@/shared/components/NavRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { assistantChangesPath, ASSISTANTS_PATH } from "../../assistant-paths.ts";
import { describeLastUse } from "../../utils/last-use.ts";

export function AssistantForm({ assistant }: { assistant: Assistant }) {
  const { id, name, lastUsedAt } = assistant;
  const [now] = useState(() => new Date());
  const form = useForm({ defaultValues: { name } });
  const { errors } = form.formState;
  const { rename, disconnect } = useAssistantActions();
  const { isPending, run } = useFormAction({ form, onDone: useGoBack(ASSISTANTS_PATH) });
  const submit = form.handleSubmit((values) => run(() => rename(id, values.name.trim())));

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        <FieldRow
          label="Nombre"
          error={errors.name?.message}
          field={form.register("name", {
            validate: (value) => value.trim() !== "" || "Escribe un nombre.",
          })}
        >
          {(input) => <input {...input} autoComplete="off" maxLength={MAX_ASSISTANT_NAME_LENGTH} />}
        </FieldRow>
        <div className="py-3.5">
          <p className="flex justify-between gap-4">
            <span className="text-secondary-foreground">Último uso</span>
            <span className="font-medium">{describeLastUse(lastUsedAt, now)}</span>
          </p>
          {lastUsedAt !== null && <p className="text-sm text-muted-foreground">Es aproximado.</p>}
        </div>
      </Card>
      <Card as="ul" className="mt-4">
        <NavRow to={assistantChangesPath(id)} title="Lo que ha hecho" />
      </Card>
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        destructive={{
          title: `¿Desconectar «${name}»?`,
          consequence:
            "Deja de entrar en este momento. Lo que registró se queda. Para volver a usarlo tendrás que conectarlo de nuevo.",
          action: "Desconectar",
          onConfirm: () => run(() => disconnect(id)),
        }}
      />
    </form>
  );
}
