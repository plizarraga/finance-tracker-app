import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

/** Letra de 17 px: con menos de 16, iOS acerca la página al enfocar el campo. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "h-13 w-full min-w-0 rounded-full border border-transparent bg-card px-[18px] text-[17px] text-foreground aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}
