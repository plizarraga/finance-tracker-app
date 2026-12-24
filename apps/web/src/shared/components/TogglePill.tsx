import { Button } from "@/components/ui/button";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { cn } from "@/shared/utils/cn";
import { SwitchRow } from "./SwitchRow.tsx";

type Props = { label: string; checked: boolean; onChange: (checked: boolean) => void };

/** Un sí o no de lo que acompaña a un monto. En la computadora es una fila más. */
export function TogglePill({ label, checked, onChange }: Props) {
  if (useIsDesktop()) return <SwitchRow label={label} checked={checked} onChange={onChange} />;
  return (
    <Button
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className={cn(checked && "border-primary bg-primary-soft text-primary")}
    >
      {label}
    </Button>
  );
}
