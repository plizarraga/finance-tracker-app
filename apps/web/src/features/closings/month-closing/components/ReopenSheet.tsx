import { monthName } from "@/shared/utils/dates";
import { ActionSheet } from "@/shared/components/ActionSheet";

type Props = { month: string; onReopen: () => Promise<unknown>; onClose: () => void };

export function ReopenSheet({ month, onReopen, onClose }: Props) {
  const name = monthName(month).toLowerCase();
  return (
    <ActionSheet
      title={`¿Reabrir ${name}?`}
      message="Vas a poder corregir sus movimientos y los de los meses de antes. Lo que respondiste se queda; para cerrarlo otra vez, todas las cuentas tienen que cuadrar."
      confirm={`Reabrir ${name}`}
      running="Reabriendo…"
      onConfirm={onReopen}
      onClose={onClose}
    />
  );
}
