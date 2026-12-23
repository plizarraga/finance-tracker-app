import type { Movement } from "contract";
import { Link } from "react-router";
import { useToday } from "@/shared/hooks/useToday";
import { DatedAmount } from "../../components/DatedAmount.tsx";
import { MovementIcon } from "../../components/MovementIcon.tsx";
import { movementPath, type MovementLinkState } from "../../movement-paths.ts";
import { describeMovement, type Names } from "../../utils/describe-movement.ts";
import { CELL, type Column, NUMBER_CELL, ResultTable, ROW, ROW_LINK } from "./ResultTable.tsx";

const COLUMNS: Column[] = [
  { label: "Nombre" },
  { label: "Categoría", className: "w-[19%]" },
  { label: "Cuenta", className: "w-[25%]" },
  { label: "Monto", className: "w-36", isNumber: true },
];

type Props = { movements: Movement[]; names: Names; period: string };

export function MovementTable({ movements, names, period }: Props) {
  const today = useToday();
  return (
    <ResultTable caption={`Movimientos en ${period}`} columns={COLUMNS}>
      {movements.map((movement) => (
        <MovementTableRow key={movement.id} movement={movement} names={names} today={today} />
      ))}
    </ResultTable>
  );
}

type RowProps = { movement: Movement; names: Names; today: string };

function MovementTableRow({ movement, names, today }: RowProps) {
  const { id, type, cents, date } = movement;
  const { title, category, accounts } = describeMovement(movement, names);
  return (
    <tr className={ROW}>
      <th scope="row" className="pr-4 text-left">
        <Link
          to={movementPath(id)}
          state={{ movement } satisfies MovementLinkState}
          className={ROW_LINK}
        >
          <MovementIcon type={type} />
          <span className="min-w-0 leading-[1.35] wrap-anywhere">{title}</span>
        </Link>
      </th>
      <td className={CELL}>{category}</td>
      <td className={CELL}>{accounts}</td>
      <td className={NUMBER_CELL}>
        <DatedAmount type={type} cents={cents} date={date} today={today} />
      </td>
    </tr>
  );
}
