import type { Movement } from "contract";
import { Link } from "react-router";
import { RowText } from "@/shared/components/RowText";
import { shortDate } from "@/shared/utils/dates";
import { movementPath, type MovementLinkState } from "../movement-paths.ts";
import { describeMovement, type Names } from "../utils/describe-movement.ts";
import { Amount } from "./Amount.tsx";

/** `withDate` es para las listas que no van agrupadas por día: «22 dic, Efectivo». */
export function MovementRow(props: { movement: Movement; names: Names; withDate?: boolean }) {
  const { movement, names, withDate = false } = props;
  const { title, place } = describeMovement(movement, names);
  const detail = withDate ? `${shortDate(movement.date)}, ${place}` : place;
  return (
    <li className="border-b">
      <Link
        to={movementPath(movement.id)}
        state={{ movement } satisfies MovementLinkState}
        className="flex min-h-[63px] items-center justify-between gap-4 transition-opacity active:opacity-55"
      >
        <RowText title={title} detail={detail} />
        <Amount type={movement.type} cents={movement.cents} />
      </Link>
    </li>
  );
}
