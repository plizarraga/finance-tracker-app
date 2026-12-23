import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

type Props = ComponentProps<"div"> & { as?: "div" | "ul" | "li" | "dl" | "fieldset" };

/** Lo que va junto, sobre el fondo gris. Cada hijo es una fila; la línea entre ellas la pone la card. */
export function Card({ as = "div", className, ...props }: Props) {
  const Tag = as as "div";
  return <Tag className={cn("divide-y rounded-card bg-card px-4", className)} {...props} />;
}
