import { useQuery } from "@tanstack/react-query";
import type { Account } from "contract";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { NavRow } from "@/shared/components/NavRow";
import { useToday } from "@/shared/hooks/useToday";
import { monthName } from "@/shared/utils/dates";
import { closingListQuery } from "../api/closings.queries.ts";
import { closingPath } from "../closing-paths.ts";
import { closingInvite, lastClosedMonth } from "../utils/closing-month.ts";

/** Aparece cuando se sabe que falta cerrar el mes que terminó. Si no se pudo saber, los saldos se ven igual. */
export function ClosingNotice({ accounts }: { accounts: Account[] }) {
  const today = useToday();
  const { data } = useQuery(closingListQuery);
  const invite = data && closingInvite(today, data, accounts);
  if (!invite) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-card px-5 py-3">
      <p className="font-medium">Ya puedes cerrar {monthName(invite.month).toLowerCase()}</p>
      <Button asChild className="border-primary text-primary">
        <Link to={closingPath(invite.month)}>
          {invite.isStarted ? "Seguir cuadrando" : "Cuadrar cuentas"}
        </Link>
      </Button>
    </div>
  );
}

/** El último mes cerrado: es donde se reabre. */
export function ClosedMonthLink() {
  const { data = [] } = useQuery(closingListQuery);
  const month = lastClosedMonth(data);
  if (!month) return null;
  return (
    <ul className="mt-6">
      <NavRow
        to={closingPath(month)}
        title={`${monthName(month)} de ${month.slice(0, 4)} está cerrado`}
      />
    </ul>
  );
}
