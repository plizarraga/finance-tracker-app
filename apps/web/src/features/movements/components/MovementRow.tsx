import type { Movement } from "contract";
import { Link } from "react-router";
import { RowText } from "@/shared/components/RowText";
import { briefDate } from "@/shared/utils/dates";
import { movementPath, type MovementLinkState } from "../movement-paths.ts";
import { describeMovement, type Names } from "../utils/describe-movement.ts";
import { Amount } from "./Amount.tsx";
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
        <span className="flex shrink-0 flex-col items-end">
          <Amount type={type} cents={cents} />
          <span className="text-sm text-muted-foreground">{briefDate(date, today)}</span>
        </span>
      </Link>
    </li>
  );
}
