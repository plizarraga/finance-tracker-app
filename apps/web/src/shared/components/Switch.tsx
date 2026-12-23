import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

type Props = Omit<ComponentProps<"input">, "type" | "role" | "onChange" | "className"> & {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** El control de un sí o no. Con su texto en la misma fila, `SwitchRow`. */
export function Switch({ checked, onChange, ...props }: Props) {
  return (
    <input
      {...props}
      type="checkbox"
      role="switch"
      checked={checked}
      aria-checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      // Mide 48 px de alto para el dedo; lo que se dibuja, de 32, son la pista (`before`) y el botón (`after`).
      className={cn(
        "relative h-12 w-13 shrink-0 cursor-pointer appearance-none focus-visible:outline-none disabled:cursor-default disabled:opacity-55 aria-disabled:opacity-55",
        "before:absolute before:inset-x-0 before:inset-y-2 before:rounded-full before:bg-switch-off before:transition-colors checked:before:bg-primary",
        "focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-primary",
        "after:absolute after:top-[11px] after:left-[3px] after:size-6.5 after:rounded-full after:bg-[#fefefe] after:transition-transform checked:after:translate-x-5",
      )}
    />
  );
}
