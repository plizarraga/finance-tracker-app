import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

/** Un trozo de contenido por llegar. El movimiento reducido lo detiene en `globals.css`. */
export function Skeleton({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="skeleton"
      className={cn("block animate-skeleton rounded-lg bg-skeleton", className)}
      {...props}
    />
  );
}
