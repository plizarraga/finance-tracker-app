import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

type Props = ComponentProps<"h1"> & {
  /** `h2` cuando la pantalla ya tiene su título y este es el de un paso. */
  as?: "h1" | "h2";
};

/** El título de una pantalla, o lo que se pregunta en ella. */
export const ScreenTitle = ({ as: Heading = "h1", className, ...props }: Props) => (
  <Heading
    {...props}
    className={cn(
      "text-xl leading-tight font-semibold tracking-[-0.5px] wrap-anywhere text-heading",
      className,
    )}
  />
);
