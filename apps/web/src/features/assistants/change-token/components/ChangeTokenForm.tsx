import type { Assistant } from "contract";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { FormError } from "@/shared/components/FormError";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useSheet } from "@/shared/hooks/useSheet";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { LeaveGuard } from "../../components/LeaveGuard.tsx";
import { TermRow } from "../../components/TermRow.tsx";
import { formatTerm, parseTerm } from "../../utils/term.ts";

const SHEET = "change";

type Props = { assistant: Assistant; onToken: (token: string) => void };

export function ChangeTokenForm({ assistant, onToken }: Props) {
  const { name, expiresInDays } = assistant;
  const form = useForm({ defaultValues: { term: formatTerm(expiresInDays) } });
  const { changeToken } = useAssistantActions();
  const { isPending, run } = useFormAction({ form, isRepeatable: true });
  const { sheet, open, close, closeThen } = useSheet();

  const change = form.handleSubmit(({ term }) =>
    // No devuelve el token: lo que devuelve una acción se queda un rato en la caché de TanStack Query.
    run(async () => onToken(await changeToken(assistant, parseTerm(term)))),
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        open(SHEET);
      }}
      className="mt-3 flex flex-1 flex-col"
    >
      <p className="mb-4 px-2 text-secondary-foreground">
        Te da un token nuevo para {name}, por si perdiste el que tiene, alguien más lo vio o va a
        caducar. Conserva su permiso y lo que ha hecho.
      </p>
      <Card>
        <TermRow field={form.register("term")} />
      </Card>
      <div className="mt-auto pt-4 md:mt-4">
        <FormError message={form.formState.errors.root?.server?.message} />
        <Button
          type="submit"
          variant="destructive"
          aria-haspopup="dialog"
          className="mb-2"
          disabled={isPending}
        >
          {isPending ? "Cambiando…" : "Cambiar token"}
        </Button>
      </div>
      {sheet === SHEET && (
        <ConfirmSheet
          title={`¿Cambiar el token de «${name}»?`}
          consequence="El de ahora deja de servir en este momento. El asistente dejará de funcionar hasta que le pegues el nuevo."
          action="Cambiar token"
          onConfirm={() => closeThen(() => void change())}
          onClose={close}
        />
      )}
      {isPending && (
        <LeaveGuard
          title="¿Salir antes de ver el token?"
          consequence="El anterior quizá ya no sirve y el nuevo solo se ve una vez. Si sales ahora, tendrás que cambiarlo otra vez."
          action="Salir sin verlo"
        />
      )}
    </form>
  );
}
