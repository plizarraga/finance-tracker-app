import { useMutation } from "@tanstack/react-query";
import type { Assistant } from "contract";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { errorMessage } from "@/core/http/client";
import { ActionSheet } from "@/shared/components/ActionSheet";
import { Card } from "@/shared/components/Card";
import { FormError } from "@/shared/components/FormError";
import { RowText } from "@/shared/components/RowText";
import { Switch } from "@/shared/components/Switch";
import { useSheet } from "@/shared/hooks/useSheet";
import { useNow } from "@/shared/hooks/useToday";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { assistantPath } from "../../assistant-paths.ts";
import { ExpiryNotice } from "../../components/ExpiryNotice.tsx";
import { describeExpiry } from "../../utils/expiry.ts";

/** Una fila por asistente conectado: su nombre abre su pantalla y el interruptor le da permiso de registrar. */
export function AssistantRows({ assistants }: { assistants: Assistant[] }) {
  const { setCanRecord } = useAssistantActions();
  const now = useNow();
  const { sheet, open, close } = useSheet();
  const takeAway = useMutation({ mutationFn: ({ id }: Assistant) => setCanRecord(id, false) });
  const saving = takeAway.isPending ? takeAway.variables.id : undefined;
  // De todos, no solo de los conectados: si se desconectó en otra pestaña, la hoja sigue ahí para decirlo.
  const toGrant = assistants.find(({ id }) => id === sheet);
  const connected = assistants.filter(({ revokedAt }) => revokedAt === null);

  return (
    <>
      {connected.length > 0 && (
        <Card as="ul" className="mt-4">
          {connected.map((assistant) => {
            const { id, name, canRecord, expiresAt } = assistant;
            const expiry = describeExpiry(expiresAt, now);
            return (
              <li key={id} className="flex items-center gap-3">
                <Link
                  to={assistantPath(id)}
                  className="flex min-h-[67px] min-w-0 flex-1 items-center gap-1.5 transition-opacity active:opacity-55"
                >
                  <RowText
                    title={name}
                    detail={
                      <>
                        {saving === id
                          ? "Guardando…"
                          : canRecord
                            ? "Consulta y registra"
                            : "Solo consulta"}
                        {expiry.state !== "never" && " · "}
                        {expiry.state === "later" && (
                          <span className="whitespace-nowrap">{expiry.text}</span>
                        )}
                        {expiry.state === "soon" && <ExpiryNotice text={expiry.text} />}
                        {expiry.state === "expired" && <ExpiryNotice text="Token caducado" />}
                      </>
                    }
                  />
                  <ChevronRight
                    aria-hidden
                    className="size-[18px] shrink-0 text-muted-foreground"
                    strokeWidth={1.8}
                  />
                </Link>
                <Switch
                  aria-label={`${name} puede registrar`}
                  checked={canRecord}
                  disabled={saving !== undefined}
                  // Dar permiso explica antes a qué. Quitarlo no pregunta.
                  onChange={(on) => (on ? open(id) : takeAway.mutate(assistant))}
                />
              </li>
            );
          })}
        </Card>
      )}
      {takeAway.error && (
        <FormError
          message={`No se cambió el permiso de ${takeAway.variables.name}. ${errorMessage(takeAway.error)}`}
        />
      )}
      {toGrant && (
        <ActionSheet
          title={`¿Dejar que ${toGrant.name} registre?`}
          message="Va a poder registrar gastos, ingresos y transferencias, corregir movimientos y deshacer lo que él hizo. No puede cerrar meses ni cambiar tus cuentas. Aquí mismo se lo quitas."
          confirm="Dejar que registre"
          running="Guardando…"
          onConfirm={() => setCanRecord(toGrant.id, true)}
          onClose={close}
        />
      )}
    </>
  );
}
