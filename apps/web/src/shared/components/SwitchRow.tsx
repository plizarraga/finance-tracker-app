import { useId } from "react";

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
        className="relative h-8 w-13 shrink-0 cursor-pointer appearance-none rounded-full bg-switch-off transition-colors before:absolute before:top-[3px] before:left-[3px] before:size-6.5 before:rounded-full before:bg-[#fefefe] before:transition-transform checked:bg-primary checked:before:translate-x-5"
      />
    </label>
  );
}
