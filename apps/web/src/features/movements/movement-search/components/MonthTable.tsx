import { Link } from "react-router";
import { ShareBar } from "@/shared/components/ShareBar";
import { formatMoney } from "@/shared/utils/money";
import { type Search, searchPath } from "../search-state.ts";
import type { MonthTotal } from "../summary.ts";
import { CELL, type Column, NUMBER_CELL, ResultTable, ROW, ROW_LINK } from "./ResultTable.tsx";

const COLUMNS: Column[] = [
  { label: "Mes" },
  { label: "Movimientos", className: "w-44" },
  { label: "Suma", className: "w-40", isNumber: true },
];

type Props = { search: Search; path: string; months: MonthTotal[]; period: string };

/** Los meses de un año. Cada uno abre sus movimientos con la misma búsqueda. */
export function MonthTable({ search, path, months, period }: Props) {
  // Un ajuste puede restar: la barra compara tamaños.
  const largest = Math.max(1, ...months.map(({ cents }) => Math.abs(cents)));
  return (
    <ResultTable caption={`Meses de ${period}`} columns={COLUMNS}>
      {months.map(({ month, name, count, cents }) => (
        <tr key={month} className={ROW}>
          <th scope="row" className="pr-8 text-left">
            <Link to={searchPath({ ...search, month, view: "month" }, path)} className={ROW_LINK}>
              <span className="w-28 shrink-0">{name}</span>
              <ShareBar share={Math.abs(cents) / largest} className="flex-1" />
            </Link>
          </th>
          <td className={CELL}>{count}</td>
          <td className={NUMBER_CELL}>{formatMoney(cents)}</td>
        </tr>
      ))}
    </ResultTable>
  );
}
