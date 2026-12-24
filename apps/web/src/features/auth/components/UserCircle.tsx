import { UserRound } from "lucide-react";
import { useState } from "react";
import { usePhoto } from "@/features/profile/api/photo.queries";
import { cn } from "@/shared/utils/cn";
import { useUserName } from "../api/session.queries.ts";
import { initialsOf } from "../initials.ts";

const SIZES = {
  tab: "size-6 text-[11px]",
  bar: "size-9 text-[15px]",
  page: "size-20 text-[30px]",
};

/**
 * La persona de la sesión, en un círculo con su foto o, si no tiene o no se puede pintar, sus iniciales. Es
 * adorno: quién es, o a dónde lleva, va en texto. Mientras llega la sesión se ve vacío y del mismo tamaño,
 * para que nada se mueva.
 */
export function UserCircle({ size }: { size: keyof typeof SIZES }) {
  const name = useUserName();
  const photo = usePhoto();
  const [broken, setBroken] = useState<string>();
  const src = photo === broken ? undefined : photo;
  const initials = name === undefined ? "" : initialsOf(name);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full leading-none font-semibold text-card",
        // La foto tapa el color que marca la pestaña abierta: en su lugar lleva un aro.
        src
          ? "in-[[aria-current=page]]:ring-2 in-[[aria-current=page]]:ring-primary in-[[aria-current=page]]:ring-offset-2 in-[[aria-current=page]]:ring-offset-card"
          : "bg-muted-foreground in-[[aria-current=page]]:bg-primary",
        SIZES[size],
      )}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="size-full rounded-full object-cover"
          onError={() => setBroken(src)}
        />
      ) : (
        name !== undefined && (initials || <UserRound className="size-3/5" strokeWidth={2} />)
      )}
    </span>
  );
}
