import { useForm, useWatch } from "react-hook-form";
import { latestAccount } from "@/features/accounts/latest-account";
import { movementInput } from "@/features/movements/api/movement-writes";
import { useNewMovement } from "@/features/movements/api/useNewMovement";
import { DateSheet } from "@/shared/components/DateSheet";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { Pill } from "@/shared/components/Pill";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useSheet } from "@/shared/hooks/useSheet";
import { briefDate } from "@/shared/utils/dates";
import { keypadCents, keypadText } from "@/shared/utils/keypad";
import type { CardView } from "../api/useCard.ts";
import { useLastPayer } from "../api/useLastPayer.ts";
import { cardPath } from "../card-paths.ts";
import { AmountEntry } from "@/shared/components/AmountEntry";
import { CardTask } from "../components/CardTask.tsx";
import { TaskTitle } from "../components/TaskTitle.tsx";
import { payableCents } from "../statement-status.ts";

/** Registra que la tarjeta ya se pagó: una transferencia hacia ella. */
export function PaymentPage() {
  return <CardTask>{(view) => <Payment view={view} />}</CardTask>;
}

function Payment({ view }: { view: CardView }) {
  const { account: card, accounts, statement, today } = view;
  const goBack = useGoBack(cardPath(card.id));
  const { sheet, open, close } = useSheet();
  const form = useForm({
    defaultValues: {
      amount: keypadText((statement && payableCents(statement)) || null),
      /** Vacía, la que se propone. */
      accountId: "",
      /** Vacía es hoy, aunque la pantalla se quede abierta de un día a otro. */
      date: "",
    },
  });
  const { control, setValue } = form;
  const [amount, chosenId, chosenDate] = useWatch({
    control,
    name: ["amount", "accountId", "date"],
  });
  const lastPayer = useLastPayer(card.id).data;
  const sources = accounts.filter(({ kind, archived }) => kind !== "credit" && !archived);
  const source = sources.find(({ id }) => id === (chosenId || lastPayer));
  const date = chosenDate || today;
  const cents = keypadCents(amount);

  const movement = useNewMovement(() => `Pago de ${card.name}`);
  const { isPending, run } = useFormAction({
    form,
    onDone: () => {
      const saved = movement.latest();
      if (saved) movement.announce(saved);
      goBack();
    },
  });

  const save = form.handleSubmit(() => {
    if (cents === 0) return;
    if (!source) return open("account");
    // Desde aquí son estas, aunque cambie el día o la propuesta antes de reintentar.
    setValue("date", date);
    setValue("accountId", source.id);
    run(() =>
      movement.save(JSON.stringify([amount, source.id, date]), () =>
        movementInput({
          type: "transfer",
          date,
          cents,
          accountId: source.id,
          toAccountId: card.id,
          categoryId: null,
          name: "",
          note: "",
        }),
      ),
    );
  });

  const serverError = form.formState.errors.root?.server?.message;
  const label = movement.isUnsaved ? "Reintentar" : "Guardar";
  return (
    <>
      <TaskTitle title="¿Cuánto pagaste?">{`Se registra como transferencia a ${card.name}`}</TaskTitle>
      <AmountEntry
        amount={amount}
        onChange={(next) => setValue("amount", next)}
        error={movement.isUnsaved ? "No se guardó. Revisa tu internet." : serverError}
        isPending={isPending}
        isIncomplete={cents === 0 || !source}
        submitLabel={cents > 0 && !source ? "Elige de dónde sale" : label}
        onSubmit={() => void save()}
      >
        <Pill
          {...(source && { label: "Sale de" })}
          isMissing={cents > 0 && !source}
          onClick={() => open("account")}
        >
          {source?.name ?? "De dónde sale"}
        </Pill>
        <Pill label="Fecha" onClick={() => open("date")}>
          {briefDate(date, today)}
        </Pill>
      </AmountEntry>
      {sheet === "account" && (
        <OptionSheet
          title="¿De dónde sale?"
          options={sources.map(({ id, name }) => ({ value: id, label: name }))}
          selected={source?.id ?? ""}
          onSelect={(id) => setValue("accountId", id)}
          onClose={close}
        >
          {sources.length === 0 && (
            <p className="py-4 text-secondary-foreground">
              Primero crea una cuenta en Preferencias.
            </p>
          )}
        </OptionSheet>
      )}
      {sheet === "date" && (
        <DateSheet
          today={today}
          value={chosenDate}
          min={latestAccount(accounts, [card.id, source?.id ?? null])?.openingDate}
          onSelect={(next) => setValue("date", next)}
          onClose={close}
        />
      )}
    </>
  );
}
