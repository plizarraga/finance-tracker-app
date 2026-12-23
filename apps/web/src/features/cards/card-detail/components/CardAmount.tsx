import type { ReactNode } from "react";
import { BigTotal } from "@/shared/components/BigTotal";
import { cn } from "@/shared/utils/cn";

type Props = {
  cents: number;
  text: string;
  /** Lo que no cuadra o lo que falta. */
  notice?: ReactNode;
  children?: ReactNode;
};

/** El monto de la tarjeta, qué significa y lo que toca hacer. */
export function CardAmount({ cents, text, notice, children }: Props) {
  return (
    <>
      <div className="px-2 pt-5">
        <BigTotal cents={cents} />
        <p className="mt-1.5 leading-[1.35] text-pretty text-secondary-foreground">{text}</p>
      </div>
      {notice && (
        <div className="mt-6 rounded-card bg-card p-4 leading-[1.35] text-pretty">{notice}</div>
      )}
      {children && (
        <div className={cn("flex flex-col gap-2", notice ? "mt-4" : "mt-6")}>{children}</div>
      )}
    </>
  );
}
