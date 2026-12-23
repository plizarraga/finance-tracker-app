import type { Movement } from "contract";
import { briefDate } from "@/shared/utils/dates";
import { Amount } from "./Amount.tsx";

type Props = Pick<Movement, "type" | "cents" | "date"> & { today: string };

/** El monto de un movimiento con su fecha debajo. */
export const DatedAmount = ({ type, cents, date, today }: Props) => (
  <span className="flex shrink-0 flex-col items-end">
    <Amount type={type} cents={cents} />
    <time dateTime={date} className="text-sm font-normal text-muted-foreground">
      {briefDate(date, today)}
    </time>
  </span>
);
