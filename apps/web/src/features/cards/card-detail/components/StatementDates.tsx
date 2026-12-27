import { type CardStatement, statementDueDate } from "contract";
import { DateLine, type DatePoint } from "@/shared/components/DateLine";
import type { StatusTone } from "@/shared/components/StatusLine";
import { paymentStatus } from "../../payment-status.ts";

/** El último día se avisa en el estado; en la línea, la fecha sigue pendiente. */
const DUE_TONES = {
  primary: "primary",
  warning: "primary",
  destructive: "destructive",
  income: "income",
} satisfies Record<StatusTone, DatePoint["tone"]>;

type Props = { statement: CardStatement; nextDate: string; today: string };

/** Del corte al siguiente. Si no hay nada que pagar, la fecha límite no importa y no se dibuja. */
export function StatementDates({ statement, nextDate, today }: Props) {
  const status = paymentStatus(statement, today);
  const due: DatePoint[] = status
    ? [{ label: "Fecha límite", date: statementDueDate(statement), tone: DUE_TONES[status.tone] }]
    : [];
  return (
    <DateLine
      label="Fechas del corte"
      today={today}
      points={[
        { label: "Corte", date: statement.date, tone: "past" },
        ...due,
        { label: "Corte", date: nextDate, tone: "next" },
      ]}
    />
  );
}
