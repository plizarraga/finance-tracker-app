import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { useRankedCategories } from "../../api/useRankedCategories.ts";
import { type Search, searchPath } from "../search-state.ts";
import { LinkRow } from "./LinkRow.tsx";

export function CategoryList({ search, today }: { search: Search; today: string }) {
  const { ranked, queries } = useRankedCategories(today);
  const { error, ...retry } = combineQueries(queries);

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
