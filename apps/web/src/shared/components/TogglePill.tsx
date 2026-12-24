import { Button } from "@/components/ui/button";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { cn } from "@/shared/utils/cn";
import { SwitchRow } from "./SwitchRow.tsx";

type Props = {
  label: string;
  checked: boolean;
  /** Por ahora no cambia, pero sigue enfocado. */
  isBusy?: boolean;
  onChange: (checked: boolean) => void;
};

/** Un sí o no de lo que acompaña a un monto. En la computadora es una fila más. */
export function TogglePill({ label, checked, isBusy = false, onChange }: Props) {
  if (useIsDesktop()) {
    return <SwitchRow label={label} checked={checked} isBusy={isBusy} onChange={onChange} />;
  }
  return (
    <Button
      aria-pressed={checked}
      aria-disabled={isBusy}
      onClick={() => !isBusy && onChange(!checked)}
      className={cn(
        "aria-disabled:opacity-55",
        checked && "border-primary bg-primary-soft text-primary",
      )}
    >
      {label}
    </Button>
  );
}
