import { UserRound } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useUserName } from "../api/session.queries.ts";
import { initialsOf } from "../initials.ts";

const SIZES = {
  tab: "size-6 text-[11px]",
  bar: "size-9 text-[15px]",
  page: "size-20 text-[30px]",
};

/**
 * La persona de la sesión, en un círculo con sus iniciales. Es adorno: quién es, o a dónde lleva, va en texto. Mientras
 * llega la sesión se ve vacío y del mismo tamaño, para que nada se mueva.
 */
export function UserCircle({ size }: { size: keyof typeof SIZES }) {
  const name = useUserName();
  const initials = name === undefined ? "" : initialsOf(name);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-muted-foreground leading-none font-semibold text-card in-[[aria-current=page]]:bg-primary",
        SIZES[size],
      )}
    >
      {name !== undefined && (initials || <UserRound className="size-3/5" strokeWidth={2} />)}
    </span>
  );
}
