import type { Category } from "contract";
import { Sheet } from "@/components/ui/sheet";
import { useRankedCategories } from "@/features/movements/api/useRankedCategories";
import { rankCategories } from "@/features/movements/utils/rank-categories";
import { Loading } from "@/shared/components/Loading";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { SkeletonRows } from "@/shared/components/SkeletonRows";

type Props = {
  kind: Category["kind"];
  categories: Category[];
  today: string;
  selected: string;
  onSelect: (id: string) => void;
  onClose: () => void;
};

/** Las activas de ese tipo, de la más usada a la menos. */
export function CategorySheet({ kind, categories, today, selected, onSelect, onClose }: Props) {
  const { ranked, queries } = useRankedCategories(today);
  const title = kind === "expense" ? "¿En qué fue?" : "¿De qué fue?";
  // Saber cuál se usa más es una ayuda: si no llega, van por nombre.
  const failed = queries.some((query) => query.error);
  const shown = ranked ?? (failed ? rankCategories(categories, []) : undefined);

  if (!shown) {
    return (
      <Sheet title={title} onClose={onClose}>
        <Loading label="Cargando categorías">
          <SkeletonRows count={5} amount={false} />
        </Loading>
      </Sheet>
    );
  }
  const options = shown
    .filter((category) => category.kind === kind)
    .map(({ id, name }) => ({ value: id, label: name }));
  return (
    <OptionSheet
      title={title}
      options={options}
      selected={selected}
      onSelect={onSelect}
      onClose={onClose}
    >
      {options.length === 0 && (
        <p className="py-4 text-secondary-foreground">
          Primero crea una categoría en Preferencias.
        </p>
      )}
    </OptionSheet>
  );
}
