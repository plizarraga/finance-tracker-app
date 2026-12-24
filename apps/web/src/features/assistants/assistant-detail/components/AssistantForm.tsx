import { type Assistant, MAX_ASSISTANT_NAME_LENGTH } from "contract";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { NavRow } from "@/shared/components/NavRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import {
  assistantChangesPath,
  ASSISTANTS_PATH,
  assistantTokenPath,
} from "../../assistant-paths.ts";
import { ExpiryNotice } from "../../components/ExpiryNotice.tsx";
import { useNow } from "../../hooks/useNow.ts";
import { describeExpiry, needsNewToken } from "../../utils/expiry.ts";
import { describeLastUse } from "../../utils/last-use.ts";

export function AssistantForm({ assistant }: { assistant: Assistant }) {
  const { id, name, lastUsedAt, expiresAt } = assistant;
  const now = useNow();
  const expiry = describeExpiry(expiresAt, now);
  const isUrgent = needsNewToken(expiry);
  const form = useForm({ defaultValues: { name } });
  const { errors } = form.formState;
  const { rename, disconnect } = useAssistantActions();
  const { isPending, run } = useFormAction({ form, onDone: useGoBack(ASSISTANTS_PATH) });
  const submit = form.handleSubmit((values) => run(() => rename(id, values.name.trim())));

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      {/* Siempre está: así se anuncia también lo que cambia con la pantalla abierta. */}
      <div role="status">
        {isUrgent && (
          <Card className="mb-4 divide-y-0 py-4">
            <p>
              <ExpiryNotice text={expiry.text} />
            </p>
            <p className="mt-1 mb-4 text-secondary-foreground">
              {expiry.state === "expired"
                ? "Ya no puede entrar. Cambia su token para que vuelva a funcionar."
                : "Después ya no va a poder entrar. Cambia su token antes para que no deje de funcionar."}
            </p>
            <Button asChild variant="primary">
              <Link to={assistantTokenPath(id)}>Cambiar token</Link>
            </Button>
          </Card>
        )}
      </div>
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
            <span className="font-medium">{describeLastUse(lastUsedAt, new Date(now))}</span>
          </p>
          {lastUsedAt !== null && <p className="text-sm text-muted-foreground">Es aproximado.</p>}
        </div>
        {!isUrgent && (
          <p className="flex justify-between gap-4 py-3.5">
            <span className="text-secondary-foreground">Token</span>
            <span className="font-medium">{expiry.text}</span>
          </p>
        )}
      </Card>
      <Card as="ul" className="mt-4">
        {!isUrgent && <NavRow to={assistantTokenPath(id)} title="Cambiar token" />}
        <NavRow to={assistantChangesPath(id)} title="Lo que ha hecho" />
      </Card>
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        destructive={{
          title: `¿Desconectar «${name}»?`,
          consequence:
            "Deja de entrar en este momento. Lo que registró se queda. Para volver a usarlo vas a tener que conectarlo de nuevo.",
          action: "Desconectar",
          onConfirm: () => run(() => disconnect(id)),
        }}
      />
    </form>
  );
}
