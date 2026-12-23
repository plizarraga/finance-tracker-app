import { type Movement, MOVEMENT_TYPE_LABELS } from "contract";
import { cn } from "@/shared/utils/cn";
import { formatMoney, shortMoney } from "@/shared/utils/money";
import { signedMoney } from "../utils/signed-money.ts";

type Props = Pick<Movement, "type" | "cents"> & {
  /** El de una plantilla: todavía no pasa, y se lee sin centavos si son cero. */
  isPlanned?: boolean;
};

/** El monto de un movimiento. El signo dice hacia dónde fue; el verde solo lo acompaña en un ingreso. */
export function Amount({ type, cents, isPlanned = false }: Props) {
  return (
    <span className={cn("font-medium whitespace-nowrap", type === "income" && "text-income")}>
      <span className="sr-only">{MOVEMENT_TYPE_LABELS[type]}, </span>
      {signedMoney({ type, cents }, isPlanned ? shortMoney : formatMoney)}
    </span>
  );
}
