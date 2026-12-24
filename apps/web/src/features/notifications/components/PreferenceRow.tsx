import type { NotificationKind } from "contract";
import { useId } from "react";
import { errorMessage } from "@/core/http/client";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useSavePreference } from "../api/notifications.queries.ts";
import { RowError } from "./RowError.tsx";

const TEXTS: Record<NotificationKind, { label: string; detail: string }> = {
  templates: { label: "Plantillas que tocan hoy", detail: "Las que esperan que las registres" },
  cardPayments: { label: "Pago de la tarjeta", detail: "Tres días antes y en la fecha límite" },
  monthClosing: { label: "Cierre de mes", detail: "El día 1, y el 5 si sigue sin cerrar" },
  assistants: { label: "Registros de tus asistentes", detail: "Cuando uno guarda algo" },
};

/** Un tipo de aviso. Cada uno se guarda aparte: que uno falle no detiene a los demás. */
export function PreferenceRow({ kind, isOn }: { kind: NotificationKind; isOn: boolean }) {
  const errorId = useId();
  const { mutate, isPending, variables, error } = useSavePreference(kind);
  return (
    <div>
      <SwitchRow
        {...TEXTS[kind]}
        checked={isPending ? variables : isOn}
        isBusy={isPending}
        errorId={error ? errorId : undefined}
        onChange={(next) => mutate(next)}
      />
      <RowError id={errorId} message={error ? errorMessage(error) : undefined} />
    </div>
  );
}
