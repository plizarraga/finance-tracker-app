import { sortTemplates, type Template } from "contract";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { latestAccount } from "@/features/accounts/latest-account";
import { movementInput } from "@/features/movements/api/movement-writes";
import { useNewMovement } from "@/features/movements/api/useNewMovement";
import { useTemplateList } from "@/features/templates/api/useTemplateList";
import { movementFrom } from "@/features/templates/utils/template-content";
import { earlyNote } from "@/features/templates/utils/template-phrases";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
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

/** Registra que la tarjeta ya se pagó: una transferencia hacia ella. */
export function PaymentPage() {
  return (
    <CardTask title={(card) => `Pago de «${card}»`}>
      {(view) => <ConfirmedPayment view={view} />}
    </CardTask>
  );
}

/** El monto se propone una vez, al abrir: hasta que la tarjeta ya cuente lo último que se registró. */
function ConfirmedPayment({ view }: { view: CardView }) {
  const { isConfirmed, refresh } = view;
  const { data: templates, isPending } = useTemplateList();
  // Sin saber si hay plantilla, el pago saldría sin ella. Si no se pudieron leer, se paga igual.
  const isReady = isConfirmed && !isPending;
  // Ya abierto se queda: guardar el pago vuelve a dejar la tarjeta sin confirmar.
  const [isOpen, setIsOpen] = useState(isReady);
  if (isReady && !isOpen) setIsOpen(true);
  if (isOpen) return <Payment view={view} templates={templates ?? []} />;
  if (refresh.error) return <LoadError {...refresh} />;
  return <FormSkeleton label="Actualizando la tarjeta" rows={2} />;
}

function Payment({ view, templates }: { view: CardView; templates: Template[] }) {
  const { account, accounts, statement, today } = view;
  const goBack = useGoBack(cardPath(account.id));
  const { sheet, open, close } = useSheet();
  const form = useForm({
    defaultValues: {
      amount: keypadText(statement?.remainingCents || null),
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
  const lastPayer = useLastPayer(account.id).data;
  const sources = accounts.filter(({ kind, archived }) => kind !== "credit" && !archived);
  const source = sources.find(({ id }) => id === (chosenId || lastPayer));
  const date = chosenDate || today;
  const cents = keypadCents(amount);

  const paysCard = ({ type, toAccountId }: Template) =>
    type === "transfer" && toAccountId === account.id;
  const [template] = sortTemplates(templates.filter(paysCard), today);

  const movement = useNewMovement({
    titleOf: ({ name }) => name,
    noteOf: (content) => earlyNote(content, today),
  });
  const { isPending, run } = useFormAction({
    form,
    fieldOf: {
      account_archived: "accountId",
      date_before_opening: "date",
      date_in_future: "date",
      month_closed: "date",
    },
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
        template
          ? movementFrom(template, today, { cents, accountId: source.id, date })
          : movementInput({
              type: "transfer",
              date,
              cents,
              accountId: source.id,
              toAccountId: account.id,
              categoryId: null,
              name: `Pago de ${account.name}`,
              note: "",
            }),
      ),
    );
  });

  /** Lo que se elige de nuevo ya no tiene el error de antes. */
  const choose = (field: "accountId" | "date", value: string) => {
    setValue(field, value);
    form.clearErrors();
  };
  const { errors } = form.formState;
  const note = `Se registra como transferencia a «${account.name}»`;
  const serverError = errors.root?.server?.message;
  return (
    <>
      <TaskTitle title="¿Cuánto pagaste?">{note}</TaskTitle>
      <AmountEntry
        note={note}
        amount={amount}
        onChange={(next) => setValue("amount", next)}
        error={movement.isUnsaved ? "No se guardó. Revisa tu internet." : serverError}
        isPending={isPending}
        isEmpty={cents === 0}
        missingLabel={cents > 0 && !source ? "Elige de dónde sale" : undefined}
        submitLabel={movement.isUnsaved ? "Reintentar" : "Guardar"}
        onSubmit={() => {
          // Un error de la API no es de un campo registrado: sin quitarlo, `handleSubmit` no manda.
          form.clearErrors();
          void save();
        }}
      >
        <Pill
          {...(source && { label: "Sale de" })}
          row={{ label: "Sale de", value: source?.name ?? "" }}
          isMissing={cents > 0 && !source}
          error={errors.accountId?.message}
          onClick={() => open("account")}
        >
          {source?.name ?? "De dónde sale"}
        </Pill>
        <Pill
          label="Fecha"
          row={{ label: "Fecha", value: briefDate(date, today) }}
          error={errors.date?.message}
          onClick={() => open("date")}
        >
          {briefDate(date, today)}
        </Pill>
      </AmountEntry>
      {sheet === "account" && (
        <OptionSheet
          title="¿De dónde sale?"
          options={sources.map(({ id, name }) => ({ value: id, label: name }))}
          selected={source?.id ?? ""}
          onSelect={(id) => choose("accountId", id)}
          onClose={close}
        >
          {sources.length === 0 && (
            <p className="py-4 text-secondary-foreground">
              Primero crea una cuenta en Tú → Cuentas y categorías.
            </p>
          )}
        </OptionSheet>
      )}
      {sheet === "date" && (
        <DateSheet
          today={today}
          value={chosenDate}
          min={latestAccount(accounts, [account.id, source?.id ?? null])?.openingDate}
          onSelect={(next) => choose("date", next)}
          onClose={close}
        />
      )}
    </>
  );
}
