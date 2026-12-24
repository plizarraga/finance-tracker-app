import { BigTotal } from "@/shared/components/BigTotal";
import { type Asked, useResults } from "../hooks/useResults.ts";
import { periodOf } from "../search-state.ts";
import { summarize } from "../summary.ts";
import { SummarySkeleton, SummaryText } from "./SummaryText.tsx";

/** El total, antes que nada. */
export const TableSummary = ({ shown }: { shown: Asked | undefined }) =>
  shown ? <Total {...shown} /> : <SummarySkeleton className="py-0" />;

function Total({ search }: Asked) {
  const { totals } = useResults(search);
  const summary = summarize(totals.data ?? [], periodOf(search));
  if (summary) return <SummaryText summary={summary} className="py-0" />;
  return (
    <div className="px-2">
      <BigTotal cents={0} />
    </div>
  );
}
