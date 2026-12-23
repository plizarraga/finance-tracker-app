import type { Movement } from "contract";
import { Link } from "react-router";
import { RowText } from "@/shared/components/RowText";
import { movementPath, type MovementLinkState } from "../movement-paths.ts";
import { describeMovement, type Names } from "../utils/describe-movement.ts";
import { DatedAmount } from "./DatedAmount.tsx";
import { MovementIcon } from "./MovementIcon.tsx";

type Props = { movement: Movement; names: Names; today: string };

export function MovementRow({ movement, names, today }: Props) {
  const { id, type, cents, date } = movement;
  const { title, detail } = describeMovement(movement, names);
  return (
    <li>
      <Link
        to={movementPath(id)}
        state={{ movement } satisfies MovementLinkState}
        className="flex min-h-18 items-center gap-3.5 transition-opacity active:opacity-55"
      >
        <MovementIcon type={type} />
        <RowText title={title} detail={detail} />
        <DatedAmount type={type} cents={cents} date={date} today={today} />
      </Link>
    </li>
  );
}
