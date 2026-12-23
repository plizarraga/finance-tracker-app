import { ChevronDown } from "lucide-react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { cn } from "@/shared/utils/cn";
import { FieldRow } from "./FieldRow.tsx";
import type { Option } from "./OptionSheet.tsx";

type Props = {
  label: string;
  options: Option<string>[];
  /** Todavía no hay nada elegido: se enseña «Elige una», que no se puede escoger. */
  isEmpty?: boolean;
  note?: string | undefined;
  error?: string | undefined;
  field: UseFormRegisterReturn;
};

/** Un campo que se elige de una lista, con el selector del teléfono. */
export function SelectRow({ label, options, isEmpty = false, note, error, field }: Props) {
  return (
    <FieldRow label={label} note={note} error={error} field={field}>
      {({ className, ...input }) => (
        <span className="relative flex min-w-0 flex-1 items-center">
          <select
            {...input}
            className={cn(
              className,
              "appearance-none truncate pr-6 [text-align-last:right]",
              isEmpty && "text-muted-foreground",
            )}
          >
            {isEmpty && (
              <option value="" disabled>
                Elige una
              </option>
            )}
            {options.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute right-0 size-[18px] text-muted-foreground"
            strokeWidth={1.8}
          />
        </span>
      )}
    </FieldRow>
  );
}
