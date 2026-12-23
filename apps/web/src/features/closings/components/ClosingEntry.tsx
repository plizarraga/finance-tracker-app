import { useQuery } from "@tanstack/react-query";
import { type Account, lastFinishedMonth, monthLabel } from "contract";
import { CalendarCheck } from "lucide-react";
import { ActionCircle } from "@/shared/components/ActionCircles";
import { Card } from "@/shared/components/Card";
import { NavRow } from "@/shared/components/NavRow";
import { useToday } from "@/shared/hooks/useToday";
import { monthName } from "@/shared/utils/dates";
import { closingListQuery } from "../api/closings.queries.ts";
import { closingPath } from "../closing-paths.ts";
import { closingInvite, lastClosedMonth } from "../utils/closing-month.ts";

/** Abre el último mes que terminó, cerrado o no: ahí también se reabre. */
export function ClosingCircle() {
  const month = lastFinishedMonth(useToday());
  return <ActionCircle to={closingPath(month)} icon={CalendarCheck} label="Cerrar mes" />;
}

/** Cómo va el mes que abre el círculo. Su renglón está desde el inicio, para no mover las cuentas al llegar. */
export function ClosingStatus({ accounts }: { accounts: Account[] | undefined }) {
  const today = useToday();
  const { data } = useQuery(closingListQuery);

  function status() {
    if (!data || !accounts) return null;
    const month = lastFinishedMonth(today);
    if (lastClosedMonth(data) === month) return `${monthLabel(month)} está cerrado`;
    const invite = closingInvite(today, data, accounts);
    if (!invite) return null;
    const name = monthName(month).toLowerCase();
    return invite.isStarted ? `El cierre de ${name} está a medias` : `Ya puedes cerrar ${name}`;
  }

  return <p className="mt-4 min-h-5 text-center text-sm text-muted-foreground">{status()}</p>;
}

/** El último mes cerrado, para reabrirlo, cuando no es el que abre el círculo. */
export function EarlierClosedMonth() {
  const today = useToday();
  const { data = [] } = useQuery(closingListQuery);
  const month = lastClosedMonth(data);
  if (!month || month === lastFinishedMonth(today)) return null;
  return (
    <Card as="ul" className="mt-6">
      <NavRow to={closingPath(month)} title={`${monthLabel(month)} está cerrado`} />
    </Card>
  );
}
