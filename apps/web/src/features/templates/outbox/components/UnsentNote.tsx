import { Link } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import { cn } from "@/shared/utils/cn";
import { isUnsent } from "../outbox-storage.ts";
import { useOutbox } from "../useOutbox.ts";

/** Junto a un saldo o una suma: lo que está por enviarse no se cuenta ahí. */
export function UnsentNote({ className }: { className?: string }) {
  const count = useOutbox().queue.filter(isUnsent).length;
  if (count === 0) return null;
  return (
    <Link
      to={REGISTER_PATH}
      className={cn(
        "flex min-h-12 w-fit items-center gap-2 px-2 text-[15px] font-medium text-primary transition-opacity active:opacity-55",
        className,
      )}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />
      {`No incluye ${count} por enviar.`}
    </Link>
  );
}
