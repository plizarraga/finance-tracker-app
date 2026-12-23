import { useMutation } from "@tanstack/react-query";
import type { Assistant } from "contract";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useSheet } from "@/shared/hooks/useSheet";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { assistantChangesPath, ASSISTANTS_PATH } from "../../assistant-paths.ts";

const SHEET = "delete";

/** Ya no entra: queda ver lo que hizo o quitarlo de la lista. */
export function DisconnectedAssistant({ assistant: { id, name } }: { assistant: Assistant }) {
  const { remove } = useAssistantActions();
  const { sheet, open, close, closeThen } = useSheet();
  const { mutate, isPending, isSuccess, error } = useMutation({
    mutationFn: remove,
    onSuccess: useGoBack(ASSISTANTS_PATH),
  });
  return (
    <div className="flex flex-1 flex-col">
      <EmptyState title="Este asistente ya está desconectado">
        Ya no puede entrar. Lo que registró se queda.
      </EmptyState>
      <Card as="ul" className="mt-6">
        <NavRow to={assistantChangesPath(id)} title="Lo que ha hecho" />
      </Card>
      <div className="mt-auto pt-4 md:mt-4">
        <FormError message={error ? errorMessage(error) : undefined} />
        <Button
          type="button"
          variant="destructive"
          aria-haspopup="dialog"
          className="mb-2"
          disabled={isPending || isSuccess}
          onClick={() => open(SHEET)}
        >
          {isPending ? "Eliminando…" : "Eliminar"}
        </Button>
      </div>
      {sheet === SHEET && (
        <ConfirmSheet
          title={`¿Eliminar «${name}»?`}
          consequence="Sale de la lista. No se puede recuperar. Lo que registró se queda con su nombre y todavía lo puedes deshacer."
          action="Eliminar"
          onConfirm={() => closeThen(() => mutate(id))}
          onClose={close}
        />
      )}
    </div>
  );
}
