import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Navigate } from "react-router";
import type { CardStatement } from "contract";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FormError } from "@/shared/components/FormError";
import { RowText } from "@/shared/components/RowText";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { cn } from "@/shared/utils/cn";
import { fullDate, monthName } from "@/shared/utils/dates";
import { signedMoney } from "@/features/movements/utils/signed-money";
import { formatMoney } from "@/shared/utils/money";
import { movePurchases } from "../api/card-writes.ts";
import type { CardView } from "../api/useCard.ts";
import { cardPath } from "../card-paths.ts";
import { CardTask } from "../components/CardTask.tsx";
import { TaskTitle } from "../components/TaskTitle.tsx";
import { selectionStatus, type SelectionStatus } from "./purchase-selection.ts";
import { statementStatus } from "../statement-status.ts";

/** El banco pide menos: qué compras seguían en proceso el día del corte. */
export function PurchasesPage() {
  return (
    <CardTask title={() => "Compras en proceso"}>{(view) => <Purchases view={view} />}</CardTask>
  );
}

function Purchases({ view }: { view: CardView }) {
  // Al pasarlas el corte cuadra antes de salir de aquí: hasta entonces se queda lo que se eligió.
  const [isSaving, setIsSaving] = useState(false);
  const statement = useFrozen(view.statement, isSaving);
  const status = statement && statementStatus(statement);
  const hasCandidates = (statement?.captured?.candidates.length ?? 0) > 0;
  if (!statement || status?.kind !== "asksLess" || !hasCandidates) {
    return <Navigate to={cardPath(view.account.id)} replace />;
  }
  return (
    <ChoosePurchases
      view={view}
      statement={statement}
      excessCents={status.cents}
      onSaving={setIsSaving}
    />
  );
}

type Props = {
  view: CardView;
  statement: CardStatement;
  excessCents: number;
  onSaving: (isSaving: boolean) => void;
};

function ChoosePurchases({ view, statement, excessCents, onSaving }: Props) {
  const { account, card, today } = view;
  const { candidates = [], suggestedIds = [] } = statement.captured ?? {};
  const queryClient = useQueryClient();
  const goBack = useGoBack(cardPath(account.id));
  const form = useForm({ defaultValues: { ids: suggestedIds } });
  const ids = useWatch({ control: form.control, name: "ids" });
  const { isPending, run } = useFormAction({ form, onDone: goBack });
  const selection = selectionStatus(candidates, ids, excessCents);
  const isBalanced = selection.kind === "balanced";
  const nextDueDate = card.nextStatement?.suggestedDueDate;

  const toggle = (id: string) =>
    form.setValue("ids", ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]);

  const submit = form.handleSubmit((values) => {
    if (!isBalanced) return;
    // Una elegida que ya no es candidata no se manda: no se ve que esté marcada.
    const movementIds = candidates.map(({ id }) => id).filter((id) => values.ids.includes(id));
    run(async () => {
      onSaving(true);
      try {
        const move = { movementIds, to: "next" } as const;
        await movePurchases(queryClient, { id: account.id, today }, statement.date, move);
      } catch (error) {
        onSaving(false);
        throw error;
      }
    });
  });

  const asked = `«${account.name}» pide ${formatMoney(excessCents)} menos`;
  const question = `¿Qué compra seguía en proceso el día del corte? Se queda con su fecha y se paga ${
    nextDueDate ? `en ${monthName(nextDueDate).toLowerCase()}` : "en el siguiente corte"
  }.`;
  return (
    <form noValidate onSubmit={submit} className="flex flex-1 flex-col">
      <TaskTitle title={asked} onDesktop={`${asked}. ${question}`}>
        {question}
      </TaskTitle>
      <div className="mt-5 flex-1">
        <Card>
          {candidates.map(({ id, name, date, cents }) => {
            const isChosen = ids.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isChosen}
                disabled={isPending}
                onClick={() => toggle(id)}
                className="flex min-h-18 w-full items-center gap-4 text-left transition-opacity active:opacity-55"
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-[7px] border-[1.5px] border-muted-foreground text-card",
                    isChosen && "border-primary bg-primary",
                  )}
                >
                  {isChosen && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <RowText title={name} detail={fullDate(date, today)} />
                </span>
                <span className="shrink-0 font-medium">
                  {signedMoney({ type: "expense", cents })}
                </span>
              </button>
            );
          })}
        </Card>
      </div>
      <div className="sticky bottom-0 -mx-4 mt-4 bg-background px-4 pt-3 lg:static lg:mt-0 lg:pt-0">
        <FormError
          message={form.formState.errors.root?.server?.message}
          className="lg:min-h-6 lg:py-0.5"
        />
        <p aria-live="polite" className="mb-4 text-center text-secondary-foreground">
          {selectionText(selection)}
        </p>
        <Button
          type="submit"
          variant="primary"
          disabled={isPending}
          aria-disabled={!isBalanced || undefined}
          className={cn(!isBalanced && "border-border bg-segment text-secondary-foreground")}
        >
          {isPending ? "Pasando…" : "Pasar al siguiente corte"}
        </Button>
        <Button
          variant="text"
          type="button"
          className="mt-2 w-full text-[17px]"
          disabled={isPending}
          onClick={goBack}
        >
          No es ninguna
        </Button>
      </div>
    </form>
  );
}

function selectionText(selection: SelectionStatus): string {
  if (selection.kind === "balanced") return "Con esto cuadra al centavo";
  const amount = formatMoney(selection.cents);
  return selection.kind === "missing" ? `Faltan ${amount}` : `Te pasas por ${amount}`;
}
