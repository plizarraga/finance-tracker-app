import type { Category } from "contract";
import type { ControllerRenderProps } from "react-hook-form";
import { ChoiceRow } from "@/shared/components/ChoiceRow";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { activeOptions } from "@/shared/utils/active-options";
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
  return (
    <>
      <ChoiceRow
        label="Categoría"
        value={chosen?.label ?? ""}
        placeholder="Elige una"
        error={error}
        field={button}
        onClick={() => open("category")}
      />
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
