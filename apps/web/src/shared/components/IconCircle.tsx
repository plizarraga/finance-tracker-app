import type { LucideIcon } from "lucide-react";
import { cn } from "@/shared/utils/cn";

const TONES = {
  neutral: "bg-icon text-foreground",
  income: "bg-income-soft text-income",
  destructive: "bg-destructive-soft text-destructive",
};

type Props = { icon: LucideIcon; tone?: keyof typeof TONES };

/** El icono a la izquierda de una fila. Es adorno: lo que dice también va en texto. */
export function IconCircle({ icon: Icon, tone = "neutral" }: Props) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-[46px] shrink-0 items-center justify-center rounded-full",
        TONES[tone],
      )}
    >
      <Icon className="size-[22px]" strokeWidth={1.8} />
    </span>
  );
}
