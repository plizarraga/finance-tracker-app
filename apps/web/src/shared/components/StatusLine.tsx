import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

const TONES = {
  primary: "bg-primary",
  warning: "bg-warning",
  destructive: "bg-destructive",
  income: "bg-income",
};

export type StatusTone = keyof typeof TONES;

type Props = { tone: StatusTone; className?: string; children: ReactNode };

/** En qué va algo: un punto de color y su texto, que dice lo mismo que el color. */
export const StatusLine = ({ tone, className, children }: Props) => (
  <p className={cn("flex items-center gap-2 leading-6 font-semibold", className)}>
    <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONES[tone])} />
    {children}
  </p>
);
