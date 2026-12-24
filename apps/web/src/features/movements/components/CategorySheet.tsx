import type { Category } from "contract";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Loading } from "@/shared/components/Loading";
import { SearchField } from "@/shared/components/SearchField";
import { SheetOption } from "@/shared/components/SheetOption";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { activeOptions } from "@/shared/utils/active-options";
import { matchesSearch } from "@/shared/utils/matches-search";
import { useRankedCategories } from "../api/useRankedCategories.ts";
import { rankCategories } from "../utils/rank-categories.ts";

/** Hasta aquí se encuentran de un vistazo; con más, se pueden buscar. */
const MAX_WITHOUT_SEARCH = 12;

type Props = {
  kind: Category["kind"];
  categories: Category[];
  today: string;
  selected: string;
  /** La que ya tenía lo que se edita: se ofrece aunque esté archivada. */
  current?: string | null | undefined;
  onSelect: (id: string) => void;
  onClose: () => void;
};

/** Las activas de ese tipo, de la más usada a la menos. Elegir una la cierra. */
export function CategorySheet(props: Props) {
  const { kind, categories, today, selected, current, onSelect, onClose } = props;
  const { ranked, queries } = useRankedCategories(today);
  const [text, setText] = useState("");
  const ofKind = categories.filter((category) => category.kind === kind);
  const hasSearch = activeOptions(ofKind, current).length > MAX_WITHOUT_SEARCH;
  // Saber cuál se usa más es una ayuda: si no llega, van por nombre.
  const failed = queries.some((query) => query.error);
  const sorted = ranked ?? (failed ? rankCategories(categories, []) : undefined);

  function content() {
    if (!sorted) {
      return (
        <Loading label="Cargando categorías">
          <SkeletonRows count={5} amount={false} />
        </Loading>
      );
    }
    const archived = ofKind.filter(({ id, archived }) => archived && id === current);
    const options = activeOptions(
      [...sorted.filter((category) => category.kind === kind), ...archived],
      current,
    );
    const found = options.filter(({ label }) => matchesSearch(label, text));
    return (
      <>
        {found.map(({ value, label }) => (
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
        {found.length === 0 && (
          <p role="status" className="py-4 text-secondary-foreground wrap-anywhere">
            {options.length === 0
              ? "Primero crea una categoría en Tú → Cuentas y categorías."
              : `Nada coincide con «${text.trim()}».`}
          </p>
        )}
      </>
    );
  }

  return (
    <Sheet
      title={kind === "expense" ? "¿En qué fue?" : "¿De qué fue?"}
      onClose={onClose}
      search={hasSearch && <SearchField label="Buscar categoría" value={text} onChange={setText} />}
    >
      {content()}
    </Sheet>
  );
}
