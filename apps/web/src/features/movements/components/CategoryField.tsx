import type { Category } from "contract";
import { ChevronDown } from "lucide-react";
import type { ControllerRenderProps } from "react-hook-form";
import { FieldRow } from "@/shared/components/FieldRow";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { activeOptions } from "@/shared/utils/active-options";
import { cn } from "@/shared/utils/cn";
import { CategorySheet } from "./CategorySheet.tsx";

type Props = {
  kind: Category["kind"];
  categories: Category[];
  /** La que ya tenía lo que se edita: se ofrece aunque esté archivada. */
  current: string | null | undefined;
  error: string | undefined;
  /** Lo que da `Controller`. */
  field: Pick<ControllerRenderProps, "name" | "ref" | "onBlur"> & {
    value: string;
    onChange: (id: string) => void;
  };
};

/** La categoría en un formulario: se ve la elegida y tocarla abre la hoja. */
export function CategoryField({ kind, categories, current, error, field }: Props) {
  const { value, onChange, ...button } = field;
  const { sheet, open, close } = useSheet();
  const today = useToday();
  const chosen = activeOptions(categories, value).find((option) => option.value === value);
  const text = chosen?.label ?? "Elige una";
  return (
    <>
      <FieldRow label="Categoría" error={error} field={button}>
        {({ className, ...input }) => (
          <button
            {...input}
            type="button"
            aria-haspopup="dialog"
            aria-label={`Categoría: ${text}`}
            onClick={() => open("category")}
            className={cn(
              className,
              "flex items-center justify-end gap-1.5 transition-opacity active:opacity-55",
              !chosen && "text-muted-foreground",
            )}
          >
            <span className="truncate">{text}</span>
            <ChevronDown
              aria-hidden
              className="size-[18px] shrink-0 text-muted-foreground"
              strokeWidth={1.8}
            />
          </button>
        )}
      </FieldRow>
      {sheet === "category" && (
        <CategorySheet
          kind={kind}
          categories={categories}
          today={today}
          selected={value}
          current={current}
          onSelect={onChange}
          onClose={close}
        />
      )}
    </>
  );
}
