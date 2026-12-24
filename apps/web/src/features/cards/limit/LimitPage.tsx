import { useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { keypadCents } from "@/shared/utils/keypad";
import { formatMoney } from "@/shared/utils/money";
import { setLimit } from "../api/card-writes.ts";
import type { CardView } from "../api/useCard.ts";
import { cardPath } from "../card-paths.ts";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { CardTask } from "../components/CardTask.tsx";
import { TaskTitle } from "../components/TaskTitle.tsx";

/** El límite que el banco acaba de dar. Aplica desde hoy. */
export function LimitPage() {
  return (
    <CardTask title={(card) => `Límite de «${card}»`}>{(view) => <Limit view={view} />}</CardTask>
  );
}

function Limit({ view: { account, card, today } }: { view: CardView }) {
  const queryClient = useQueryClient();
  const form = useForm({ defaultValues: { amount: "" } });
  const amount = useWatch({ control: form.control, name: "amount" });
  const { isPending, run } = useFormAction({
    form,
    onDone: useGoBack(cardPath(account.id)),
  });
  const { limitCents } = card;

  const save = form.handleSubmit((values) => {
    const cents = keypadCents(values.amount);
    if (cents > 0) run(() => setLimit(queryClient, { id: account.id, today }, cents));
  });

  const isFirst = limitCents === null;
  const note = isFirst
    ? "Viene en tu estado de cuenta como límite de crédito"
    : `Hoy es de ${formatMoney(limitCents)}`;
  return (
    <>
      <TaskTitle title={isFirst ? "¿Cuál es tu límite?" : "¿Cuál es tu nuevo límite?"}>
        {note}
      </TaskTitle>
      <AmountEntry
        label={isFirst ? "Límite" : "Nuevo límite"}
        note={note}
        amount={amount}
        onChange={(next) => form.setValue("amount", next)}
        error={form.formState.errors.root?.server?.message}
        isPending={isPending}
        isEmpty={keypadCents(amount) === 0}
        onSubmit={() => void save()}
      />
    </>
  );
}
