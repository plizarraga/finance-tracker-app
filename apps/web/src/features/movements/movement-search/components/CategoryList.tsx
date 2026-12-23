import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Section } from "@/shared/components/Section";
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
    <Section title="Tus categorías">
      {ranked ? (
        <Card as="ul">
          {ranked.map(({ id, name }) => (
            <LinkRow key={id} to={searchPath({ ...search, categoryId: id })} title={name} />
          ))}
        </Card>
      ) : (
        <Loading label="Cargando categorías">
          <SkeletonRows count={7} amount={false} />
        </Loading>
      )}
    </Section>
  );
}
