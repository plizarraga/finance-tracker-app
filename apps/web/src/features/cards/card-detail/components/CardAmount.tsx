import type { ReactNode } from "react";
import { BigTotal } from "@/shared/components/BigTotal";
import { StatusLine } from "@/shared/components/StatusLine";
import { cn } from "@/shared/utils/cn";
import type { PaymentStatus } from "../../payment-status.ts";

type Props = {
  cents: number;
  text: string;
  status?: PaymentStatus | null;
  /** Lo que no cuadra o lo que falta. */
  notice?: ReactNode;
  children?: ReactNode;
};

/** El monto de la tarjeta, qué significa y lo que toca hacer. */
export function CardAmount({ cents, text, status, notice, children }: Props) {
  return (
    <>
      <div className="px-2 pt-5">
        <BigTotal cents={cents} />
        <p className="mt-1 leading-[1.35] text-pretty text-secondary-foreground">{text}</p>
        {status && (
          <StatusLine tone={status.tone} className="pt-3">
            {status.text}
          </StatusLine>
        )}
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
