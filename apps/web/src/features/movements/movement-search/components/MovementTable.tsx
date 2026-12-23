import type { Movement } from "contract";
import { Link } from "react-router";
import { shortDate } from "@/shared/utils/dates";
import { Amount } from "../../components/Amount.tsx";
import { MovementIcon } from "../../components/MovementIcon.tsx";
import { movementPath, type MovementLinkState } from "../../movement-paths.ts";
import { describeMovement, type Names } from "../../utils/describe-movement.ts";
import { CELL, type Column, NUMBER_CELL, ResultTable, ROW, ROW_LINK } from "./ResultTable.tsx";

const COLUMNS: Column[] = [
  { label: "Fecha", className: "w-22" },
  { label: "Nombre" },
  { label: "Categoría", className: "w-[19%]" },
  { label: "Cuenta", className: "w-[25%]" },
  { label: "Monto", className: "w-36", isNumber: true },
];

type Props = { movements: Movement[]; names: Names; period: string };

export const MovementTable = ({ movements, names, period }: Props) => (
  <ResultTable caption={`Movimientos en ${period}`} columns={COLUMNS}>
    {movements.map((movement) => (
      <MovementTableRow key={movement.id} movement={movement} names={names} />
    ))}
  </ResultTable>
);

function MovementTableRow({ movement, names }: { movement: Movement; names: Names }) {
  const { id, type, cents, date } = movement;
  const { title, category, accounts } = describeMovement(movement, names);
  return (
    <tr className={ROW}>
      <td className={CELL}>
        <time dateTime={date}>{shortDate(date)}</time>
      </td>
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
        <Amount type={type} cents={cents} />
      </td>
    </tr>
  );
}
