import type { UseFormRegisterReturn } from "react-hook-form";
import { cn } from "@/shared/utils/cn";
import { FieldRow } from "./FieldRow.tsx";

type Props = {
  label: string;
  min: string | undefined;
  max: string;
  error: string | undefined;
  field: UseFormRegisterReturn;
};

/** Un día, con el selector del teléfono. */
export function DateRow({ label, min, max, error, field }: Props) {
  return (
    <FieldRow label={label} error={error} field={field}>
      {(input) => (
        <input
          {...input}
          type="date"
          min={min}
          max={max}
          className={cn(input.className, "ml-auto w-auto flex-none appearance-none")}
        />
      )}
    </FieldRow>
  );
}
