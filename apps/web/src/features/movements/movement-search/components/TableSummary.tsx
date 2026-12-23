import { BigTotal } from "@/shared/components/BigTotal";
import { type Asked, useResults } from "../hooks/useResults.ts";
import { periodOf } from "../search-state.ts";
import { summarize } from "../summary.ts";
import { SummarySkeleton, SummaryText } from "./SummaryText.tsx";

type Props = { shown: Asked | undefined; hasFailed: boolean };

/** El total, antes que nada. Su alto no cambia: el buscador de abajo no se mueve mientras se escribe. */
export const TableSummary = ({ shown, hasFailed }: Props) => (
  <div className="min-h-[109px]">
    {!hasFailed && (shown ? <Total {...shown} /> : <SummarySkeleton className="py-0" />)}
  </div>
);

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
