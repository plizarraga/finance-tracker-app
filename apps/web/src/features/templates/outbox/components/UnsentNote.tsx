import { Link } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import { cn } from "@/shared/utils/cn";
import { useOutbox } from "../useOutbox.ts";

/** Junto a un saldo o una suma: lo que está por enviarse no se cuenta ahí. */
export function UnsentNote({ className }: { className?: string }) {
  // Lo que se deshizo y no se pudo borrar sí está en la cuenta.
  const count = useOutbox().queue.filter(({ undone }) => !undone).length;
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
