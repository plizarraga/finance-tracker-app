import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/sheet";
import { SheetOption } from "./SheetOption.tsx";

export type Option<T> = { value: T; label: string };

type Props<T> = {
  title: string;
  options: Option<T>[];
  selected: T;
  onSelect: (value: T) => void;
  onClose: () => void;
  /** Lo que va después de las opciones. */
  children?: ReactNode;
};

/** Una hoja con una pregunta y sus respuestas. Elegir una la cierra. */
export function OptionSheet<T extends string>(props: Props<T>) {
  const { title, options, selected, onSelect, onClose, children } = props;
  return (
    <Sheet title={title} onClose={onClose}>
      {options.map(({ value, label }) => (
        <SheetOption
          key={value}
          isSelected={value === selected}
          onClick={() => {
            onSelect(value);
            onClose();
          }}
        >
          {label}
        </SheetOption>
      ))}
      {children}
    </Sheet>
  );
}
