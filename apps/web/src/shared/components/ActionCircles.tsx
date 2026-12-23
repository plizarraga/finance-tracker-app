import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { cn } from "@/shared/utils/cn";

/** Lo que se puede crear desde una pantalla, bajo su buscador o su total. Hasta cuatro a 320 px. */
export function ActionCircles({ children }: { children: ReactNode }) {
  return <div className="mt-5 -mb-1 flex justify-center gap-1">{children}</div>;
}

type Props = {
  to: string;
  state?: unknown;
  icon: LucideIcon;
  label: string;
  /** La que más se usa en la pantalla: solo una. */
  isPrimary?: boolean;
};

export function ActionCircle({ to, state, icon: Icon, label, isPrimary = false }: Props) {
  return (
    <Link
      to={to}
      state={state}
      className="flex max-w-32 min-w-0 flex-1 flex-col items-center gap-1.5 rounded-card text-center text-sm leading-tight font-medium transition-opacity active:opacity-55"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-16 items-center justify-center rounded-full bg-card",
          isPrimary && "bg-primary-soft text-primary",
        )}
      >
        <Icon className="size-[25px]" strokeWidth={1.8} />
      </span>
      {label}
    </Link>
  );
}
