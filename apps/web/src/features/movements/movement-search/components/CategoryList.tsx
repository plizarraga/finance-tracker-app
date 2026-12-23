import { useQuery } from "@tanstack/react-query";
import { addDays } from "contract";
import { useMemo } from "react";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { movementTotalsQuery } from "../../api/movements.queries.ts";
import { rankCategories } from "../rank-categories.ts";
import { type Search, searchPath } from "../search-state.ts";
import { LinkRow } from "./LinkRow.tsx";

/** Días que cuentan para saber cuáles se usan más, con hoy incluido. */
const RECENT_DAYS = 90;

export function CategoryList({ search, today }: { search: Search; today: string }) {
  const categories = useQuery(categoriesQuery);
  const usage = useQuery(
    movementTotalsQuery({ from: addDays(today, 1 - RECENT_DAYS), to: today }, "category"),
  );
  const { error, ...retry } = combineQueries([categories, usage]);
  // Espera a las dos: con una sola, la lista se reordenaría a la vista.
  const ranked = useMemo(
    () => categories.data && usage.data && rankCategories(categories.data, usage.data),
    [categories.data, usage.data],
  );

  if (error) return <LoadError error={error} {...retry} />;
  if (ranked?.length === 0) return null;
  return (
    <>
      <h2 className="mt-6 text-sm font-medium text-muted-foreground">Tus categorías</h2>
      {ranked ? (
        <ul>
          {ranked.map(({ id, name }) => (
            <LinkRow key={id} to={searchPath({ ...search, categoryId: id })} title={name} />
          ))}
        </ul>
      ) : (
        <Loading label="Cargando categorías">
          <SkeletonRows count={7} amount={false} />
        </Loading>
      )}
    </>
  );
}
