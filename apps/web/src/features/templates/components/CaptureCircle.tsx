import type { TemplateType } from "contract";
import { ArrowDownToLine, ArrowLeftRight, type LucideIcon, Plus } from "lucide-react";
import { usePreparedAccounts } from "@/features/movements/api/useProposedAccounts";
import { ActionCircle } from "@/shared/components/ActionCircles";
import { BLANK_CAPTURE_PATH, type BlankCaptureState } from "../template-paths.ts";

const CAPTURES: Record<TemplateType, { label: string; icon: LucideIcon }> = {
  expense: { label: "Gasto", icon: Plus },
  income: { label: "Ingreso", icon: ArrowDownToLine },
  transfer: { label: "Transferir", icon: ArrowLeftRight },
};

type Props = {
  type: TemplateType;
  /** A dónde se vuelve al guardar. Sin ella, la captura se confirma y ofrece guardarla como plantilla. */
  returnTo?: string;
  isPrimary?: boolean;
};

/** Abre la captura con su tipo ya elegido. */
export function CaptureCircle({ type, returnTo, isPrimary }: Props) {
  usePreparedAccounts(type);
  const start = { type, ...(returnTo && { returnTo }) };
  return (
    <ActionCircle
      to={BLANK_CAPTURE_PATH}
      state={{ start } satisfies BlankCaptureState}
      {...CAPTURES[type]}
      {...(isPrimary && { isPrimary })}
    />
  );
}
