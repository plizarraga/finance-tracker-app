import { useInfiniteQuery } from "@tanstack/react-query";
import { type AssistantMovementChange, localDate } from "contract";
import { useParams } from "react-router";
import { useNames } from "@/features/movements/api/useNames";
import { LoadMore } from "@/features/movements/components/LoadMore";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { Screen } from "@/shared/components/Screen";
import { Section } from "@/shared/components/Section";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { briefDate } from "@/shared/utils/dates";
import { assistantChangesQuery } from "../api/assistants.queries.ts";
import { assistantPath, ASSISTANTS_PATH } from "../assistant-paths.ts";
import { ChangeRow } from "./components/ChangeRow.tsx";

/** Lo que han hecho los asistentes, también los desconectados, o con `id` solo uno. */
export function ChangeListPage() {
  const { id } = useParams();
  return (
    <Screen
      title={id ? "Lo que ha hecho" : "Lo que han hecho"}
      back={<BackButton fallback={id ? assistantPath(id) : ASSISTANTS_PATH} />}
    >
      <Changes assistantId={id} />
    </Screen>
  );
}

function Changes({ assistantId }: { assistantId: string | undefined }) {
  const today = useToday();
  const sheets = useSheet();
  const pages = useInfiniteQuery(assistantChangesQuery(assistantId));
  const { names, queries } = useNames();
  const { error, ...retry } = combineQueries([pages, ...queries]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!pages.data || !names) {
    return (
      <Loading label="Cargando lo que han hecho">
        <SkeletonRows count={5} detail icon className="mt-6" />
      </Loading>
    );
  }
  const changes = pages.data.pages.flatMap((page) => page.changes);
  if (changes.length === 0) {
    return (
      <EmptyState title="Aún no hay nada">
        Aquí vas a ver lo que registren y corrijan los asistentes, y podrás deshacerlo.
      </EmptyState>
    );
  }
  return (
    <>
      {[...byDay(changes)].map(([day, ofDay]) => (
        <Section key={day} title={briefDate(day, today)}>
          <Card as="ul">
            {ofDay.map((change) => (
              <ChangeRow key={change.id} {...{ change, names, today, sheets }} />
            ))}
          </Card>
        </Section>
      ))}
      <LoadMore query={pages} />
    </>
  );
}

/** Por el día en que se hicieron, que puede no ser el del movimiento. */
const byDay = (changes: AssistantMovementChange[]) =>
  Map.groupBy(changes, ({ createdAt }) => localDate(new Date(createdAt)));
