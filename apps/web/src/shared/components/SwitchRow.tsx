import { useId } from "react";
import { Switch } from "./Switch.tsx";

type Props = {
  label: string;
  detail: string;
  checked: boolean;
  /** Se está guardando: sigue enfocado, pero no cambia otra vez. */
  isBusy?: boolean;
  onChange: (checked: boolean) => void;
};

/** Un sí o no en una fila: toda la fila lo cambia. */
export function SwitchRow({ label, detail, checked, isBusy = false, onChange }: Props) {
  const id = useId();
  return (
    <label
      htmlFor={`${id}-switch`}
      className="flex min-h-[67px] cursor-pointer items-center justify-between gap-4 transition-opacity active:opacity-55"
    >
      <span className="min-w-0 py-2">
        <span id={`${id}-label`} className="block text-secondary-foreground">
          {label}
        </span>
        <span id={`${id}-detail`} className="block text-sm text-muted-foreground">
          {detail}
        </span>
      </span>
      <Switch
        id={`${id}-switch`}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-detail`}
        checked={checked}
        aria-busy={isBusy}
        aria-disabled={isBusy}
        onChange={isBusy ? () => {} : onChange}
      />
    </label>
  );
}
