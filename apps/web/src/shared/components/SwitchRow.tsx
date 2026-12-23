import { useId } from "react";
import { cn } from "@/shared/utils/cn";

type Props = {
  label: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** Un sí o no en una fila: toda la fila lo cambia. */
export function SwitchRow({ label, detail, checked, onChange }: Props) {
  const id = useId();
  return (
    <label className="flex min-h-[67px] cursor-pointer items-center justify-between gap-4 border-b transition-opacity active:opacity-55">
      <span className="min-w-0 py-2">
        <span id={`${id}-label`} className="block text-secondary-foreground">
          {label}
        </span>
        <span id={`${id}-detail`} className="block text-sm text-muted-foreground">
          {detail}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-detail`}
        checked={checked}
        aria-checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        // Mide 48 px de alto para el dedo; lo que se dibuja, de 32, son la pista (`before`) y el botón (`after`).
        className={cn(
          "relative h-12 w-13 shrink-0 cursor-pointer appearance-none focus-visible:outline-none",
          "before:absolute before:inset-x-0 before:inset-y-2 before:rounded-full before:bg-switch-off before:transition-colors checked:before:bg-primary",
          "focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-primary",
          "after:absolute after:top-[11px] after:left-[3px] after:size-6.5 after:rounded-full after:bg-[#fefefe] after:transition-transform checked:after:translate-x-5",
        )}
      />
    </label>
  );
}
