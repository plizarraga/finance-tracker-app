import { Link } from "react-router";
import { categoryMovementsPath } from "@/features/movements/movement-paths";
import { Card } from "@/shared/components/Card";
import { Section } from "@/shared/components/Section";
import { formatMoney } from "@/shared/utils/money";
import type { CategorySpending } from "../utils/spending.ts";

type Props = { month: string; categories: CategorySpending[] };

/** Cada categoría abre sus movimientos de ese mes. */
export function CategorySpendingList({ month, categories }: Props) {
  const isCompared = categories.some(({ average }) => average !== undefined);
  return (
    <Section title="Gastos por categoría">
      {isCompared && (
        <p aria-hidden className="mb-2 flex items-center gap-2 px-2 text-sm text-muted-foreground">
          <span className="h-3.5 w-0.5 rounded-full bg-foreground" />
          Tu promedio al mes
        </p>
      )}
      <Card as="ul">
        {categories.map((category) => (
          <CategoryRow key={category.id} month={month} category={category} />
        ))}
      </Card>
    </Section>
  );
}

function CategoryRow({ month, category }: { month: string; category: CategorySpending }) {
  const { id, name, cents, average, share, averageShare } = category;
  return (
    <li>
      <Link
        to={categoryMovementsPath(id, month)}
        className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 transition-opacity active:opacity-55 lg:grid-cols-[168px_minmax(0,1fr)_200px]"
      >
        <span className="leading-[1.35] font-medium wrap-anywhere">{name}</span>{" "}
        <Bar share={share} averageShare={averageShare} />
        <span className="text-right">
          <span className="block font-medium whitespace-nowrap">{formatMoney(cents)}</span>{" "}
          {average !== undefined && (
            <span className="block text-sm whitespace-nowrap text-muted-foreground">
              {formatMoney(average)} en promedio
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Acompaña a las cifras de la fila, que dicen lo mismo: por eso el lector de pantalla no la anuncia. */
const Bar = ({ share, averageShare }: Pick<CategorySpending, "share" | "averageShare">) => (
  <span
    aria-hidden
    className="relative order-last col-span-2 h-2 rounded-full bg-icon lg:order-none lg:col-span-1"
  >
    <span
      className="absolute inset-y-0 left-0 min-w-2 rounded-full bg-primary"
      style={{ width: percent(share) }}
    />
    {averageShare !== undefined && (
      <span
        className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
        style={{ left: percent(averageShare) }}
      />
    )}
  </span>
);

const percent = (share: number) => `${share * 100}%`;
