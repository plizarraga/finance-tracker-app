import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

/** La columna de toda pantalla, con el área segura de arriba. El espacio de abajo lo pone quien la usa. */
export function PageContainer(props: { className?: string; children: ReactNode }) {
  return (
    <main
      className={cn(
        "mx-auto min-h-dvh max-w-[480px] px-4 pt-[max(24px,env(safe-area-inset-top))]",
        props.className,
      )}
    >
      {props.children}
    </main>
  );
}
