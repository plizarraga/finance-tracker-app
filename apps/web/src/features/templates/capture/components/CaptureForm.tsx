import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Account,
  addDays,
  type Category,
  MOVEMENT_TYPE_LABELS,
  type Template,
  TEMPLATE_TYPES,
} from "contract";
import { ChevronDown, Pencil } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { REGISTER_PATH } from "@/core/config/paths";
import { isUnresolved } from "@/core/http/client";
import { reserveAttempt } from "@/core/http/create-once";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import type { AccountName } from "@/features/accounts/api/account-names";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import {
  createMovement,
  deleteMovement,
  type MovementContent,
} from "@/features/movements/api/movement-writes";
import { CategorySheet } from "@/features/movements/components/CategorySheet";
import { useProposedAccounts } from "@/features/movements/api/useProposedAccounts";
import { BackButton } from "@/shared/components/BackButton";
import { OptionSheet } from "@/shared/components/OptionSheet";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { cn } from "@/shared/utils/cn";
import { shortDate } from "@/shared/utils/dates";
import { shortMoney } from "@/shared/utils/money";
import { type CaptureValues, captureContent, missingChoice } from "../capture-values.ts";
import { type Key, keypadCents, keypadLabel, pressKey } from "../keypad.ts";
import { DateSheet } from "./DateSheet.tsx";
import { Keypad } from "./Keypad.tsx";
import { NameSheet } from "./NameSheet.tsx";
import { Pill } from "./Pill.tsx";

export type Saved = { id: string; content: MovementContent; values: CaptureValues };

type Props = {
  template?: Template | undefined;
  initial: CaptureValues;
  accounts: AccountName[];
  categories: Category[];
  onSaved: (saved: Saved) => void;
};

const MISSING_LABELS = {
  account: "Elige la cuenta",
  destination: "Elige a dónde va",
  category: "Elige la categoría",
};
const ACCOUNT_QUESTIONS = {
  expense: "¿Con qué pagaste?",
  income: "¿A dónde entró?",
  transfer: "¿De dónde sale?",
};

/** El teclado, las píldoras con lo demás y Guardar. Con plantilla es Capturar; sin ella, Otro. */
export function CaptureForm({ template, initial, accounts, categories, onSaved }: Props) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  const today = useToday();
  const { sheet, open, close } = useSheet();
  const form = useForm<CaptureValues>({ defaultValues: initial });
  const { control, setValue } = form;
  const typed = useWatch({ control }) as CaptureValues;
  // El monto que ya venía se reemplaza con el primer número, como en una calculadora.
  const [isTyping, setIsTyping] = useState(false);
  const [isUnsaved, setIsUnsaved] = useState(false);

  const active = accounts.filter((account) => !account.archived);
  const proposed = useProposedAccounts(typed.kind, active, template === undefined);
  const accountId = typed.accountId || proposed.accountId;
  const toAccountId = typed.toAccountId || proposed.toAccountId;
  const values: CaptureValues = {
    ...typed,
    name: typed.name || (template?.name ?? ""),
    accountId,
    // Al elegir como origen la que era el destino, hay que elegir otro.
    toAccountId: toAccountId === accountId ? "" : toAccountId,
    date: typed.date || today,
  };
  const { kind } = values;
  const cents = keypadCents(values.amount);
  const missing = missingChoice(values);
  const nameOf = (id: string) => [...accounts, ...categories].find((one) => one.id === id)?.name;

  /** El `id` es de este formulario; al deshacer se monta otro. */
  const [newId] = useState(() => crypto.randomUUID());
  const attempt = useRef<{ key: string; id: string; content: MovementContent }>(undefined);
  const inFlight = useRef<Promise<unknown>>(undefined);

  const { isPending, run } = useFormAction({
    form,
    onDone: () => {
      if (attempt.current) onSaved({ ...attempt.current, values: { ...values, date: typed.date } });
    },
  });

  async function save() {
    // Desde aquí la fecha es esta, aunque cambie el día antes de reintentar.
    setValue("date", values.date);
    const key = JSON.stringify(values);
    if (attempt.current?.key !== key) {
      const content = captureContent(values, template, today);
      // Con el `id` del intento de antes, si hubo: corregirlo no crea otro.
      const id = attempt.current?.id ?? newId;
      attempt.current = { key, ...reserveAttempt(queryClient, content, id) };
    }
    const { id, content } = attempt.current;
    setIsUnsaved(false);
    inFlight.current = createMovement(queryClient, id, content);
    try {
      await inFlight.current;
    } catch (error) {
      setIsUnsaved(isUnresolved(error));
      throw error;
    } finally {
      inFlight.current = undefined;
    }
  }

  function submit() {
    if (cents === 0) return;
    if (missing) open(missing);
    else void form.handleSubmit(() => run(save))();
  }

  /** Se salió a medio guardar: el resultado se cuenta en la pantalla que sigue. */
  const handOver = useEffectEvent(() => {
    let request = inFlight.current;
    const current = attempt.current;
    if (!request || !current) return;
    const { id, content } = current;
    const title = content.name || nameOf(values.categoryId) || MOVEMENT_TYPE_LABELS[kind];
    notice.start({
      key: `capture:${id}`,
      running: "Guardando…",
      done: `${title}, ${shortMoney(content.cents)} guardado`,
      failed: `No se guardó ${title}.`,
      run: () => {
        const sent = request ?? createMovement(queryClient, id, content);
        request = undefined;
        return sent;
      },
      undo: () => deleteMovement(queryClient, id),
      showOnNext: true,
    });
  });
  // Antes de que la otra pantalla se presente al aviso.
  useLayoutEffect(() => () => handOver(), []);

  function press(key: Key) {
    if (isPending) return;
    setValue("amount", pressKey(isTyping || key === "<" ? values.amount : "", key));
    setIsTyping(true);
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) {
      return;
    }
    // La coma de los miles no se teclea aquí: se ignora, y «1,234» queda en $1,234.
    if (/^[0-9.]$/.test(event.key)) press(event.key as Key);
    else if (event.key === "Backspace") press("<");
    // Sobre un botón, Enter es ese botón.
    else if (event.key === "Enter" && !event.repeat && !isOnControl(event.target)) submit();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const opening = useQuery(accountsQuery).data;
  const accountOptions = (excluded?: string) =>
    active.filter(({ id }) => id !== excluded).map(({ id, name }) => ({ value: id, label: name }));
  const archived = template ? archivedNotes(template, values, accounts, categories) : [];
  const serverError = form.formState.errors.root?.server?.message;
  const error = isUnsaved ? "No se guardó. Revisa tu internet." : serverError;

  return (
    <>
      <title>{`${template ? values.name : MOVEMENT_TYPE_LABELS[kind]} · Finanzas`}</title>
      <header className="-mx-3 flex min-h-12 items-center">
        <BackButton fallback={REGISTER_PATH} />
        <h1 className="flex min-w-0 flex-1 justify-center font-semibold">
          <button
            type="button"
            onClick={() => open(template ? "name" : "kind")}
            className="flex min-h-12 min-w-12 items-center justify-center gap-1.5 px-2 transition-opacity active:opacity-55"
          >
            <span className="line-clamp-2 leading-tight wrap-anywhere">
              {template ? values.name : MOVEMENT_TYPE_LABELS[kind]}
              {template && (
                <>
                  <span className="sr-only">, cambiar nombre</span>
                  {/* El espacio duro lo deja junto a la última palabra si el nombre ocupa dos líneas. */}
                  {"\u00a0"}
                  <Pencil
                    aria-hidden
                    className="inline size-4 text-muted-foreground"
                    strokeWidth={1.8}
                  />
                </>
              )}
            </span>
            {!template && (
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.8}
              />
            )}
          </button>
        </h1>
        <span className="w-12 shrink-0" />
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
        <Figure text={values.amount} />
        <div className="flex max-w-full flex-wrap justify-center gap-2">
          {kind !== "transfer" && values.categoryId !== template?.categoryId && (
            <Pill
              label={values.categoryId && "Categoría"}
              isMissing={cents > 0 && missing === "category"}
              onClick={() => open("category")}
            >
              {nameOf(values.categoryId) ?? "Categoría"}
            </Pill>
          )}
          <Pill
            label={values.accountId && (kind === "transfer" ? "Sale de" : "Cuenta")}
            isMissing={cents > 0 && missing === "account"}
            onClick={() => open("account")}
          >
            {nameOf(values.accountId) ?? (kind === "transfer" ? "De dónde sale" : "Cuenta")}
          </Pill>
          {kind === "transfer" && (
            <Pill
              isMissing={cents > 0 && missing === "destination"}
              onClick={() => open("destination")}
            >
              {values.toAccountId ? `A ${nameOf(values.toAccountId)}` : "A dónde va"}
            </Pill>
          )}
          <Pill onClick={() => open("date")}>{dateLabel(values.date, today)}</Pill>
          {!template && (
            <Pill label={values.name && "Nombre"} onClick={() => open("name")}>
              {values.name || "Nombre"}
            </Pill>
          )}
        </div>
        {archived.map((note) => (
          <p key={note} className="-mt-2 text-center text-sm text-secondary-foreground">
            {note}
          </p>
        ))}
      </div>

      <Keypad onPress={press} />
      <div className="mt-4">
        {error && (
          <p role="alert" className="pb-3 text-center text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          variant="primary"
          disabled={isPending}
          aria-disabled={cents === 0 || undefined}
          onClick={submit}
          className={cn(
            (cents === 0 || missing) && "border-border bg-segment text-secondary-foreground",
          )}
        >
          {isPending
            ? "Guardando…"
            : cents > 0 && missing
              ? MISSING_LABELS[missing]
              : isUnsaved
                ? "Reintentar"
                : "Guardar"}
        </Button>
      </div>

      {sheet === "kind" && (
        <OptionSheet
          title="¿Qué es?"
          options={TEMPLATE_TYPES.map((value) => ({ value, label: MOVEMENT_TYPE_LABELS[value] }))}
          selected={kind}
          onSelect={(next) => {
            if (next === kind) return;
            setValue("kind", next);
            // Cada tipo tiene sus categorías y su cuenta de costumbre.
            for (const field of ["categoryId", "accountId", "toAccountId"] as const) {
              setValue(field, "");
            }
          }}
          onClose={close}
        />
      )}
      {sheet === "category" && kind !== "transfer" && (
        <CategorySheet
          kind={kind}
          categories={categories}
          today={today}
          selected={values.categoryId}
          onSelect={(id) => setValue("categoryId", id)}
          onClose={close}
        />
      )}
      {sheet === "account" && (
        <OptionSheet
          title={ACCOUNT_QUESTIONS[kind]}
          options={accountOptions()}
          selected={values.accountId}
          onSelect={(id) => {
            setValue("accountId", id);
          }}
          onClose={close}
        >
          {active.length === 0 && (
            <p className="py-4 text-secondary-foreground">
              Primero crea una cuenta en Preferencias.
            </p>
          )}
        </OptionSheet>
      )}
      {sheet === "destination" && (
        <OptionSheet
          title="¿A dónde va?"
          options={accountOptions(values.accountId)}
          selected={values.toAccountId}
          onSelect={(id) => {
            setValue("accountId", values.accountId);
            setValue("toAccountId", id);
          }}
          onClose={close}
        />
      )}
      {sheet === "date" && (
        <DateSheet
          today={today}
          value={typed.date}
          min={latestOpening(opening, values)}
          onSelect={(date) => setValue("date", date)}
          onClose={close}
        />
      )}
      {sheet === "name" && (
        <NameSheet
          value={values.name}
          onSelect={(name) => setValue("name", name)}
          onClose={close}
        />
      )}
    </>
  );
}

const isOnControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest("button, a, input") !== null;

/** La cifra. Entre más larga, más chica: cabe en un renglón a 320 px. */
function Figure({ text }: { text: string }) {
  const label = keypadLabel(text);
  return (
    <output
      aria-label="Monto"
      className={cn(
        "font-semibold tracking-[-0.03em] whitespace-nowrap",
        text ? "text-heading" : "text-muted-foreground",
        label.length <= 7 && "text-[64px]",
        label.length > 7 && label.length <= 10 && "text-[min(52px,14vw)]",
        label.length > 10 && "text-[min(44px,11.5vw)]",
        // Al final: `cn` descarta un interlineado que va antes del tamaño.
        "leading-[1.05]",
      )}
    >
      {label}
    </output>
  );
}

function dateLabel(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, -1)) return "Ayer";
  return date.slice(0, 4) === today.slice(0, 4)
    ? shortDate(date)
    : `${shortDate(date)} ${date.slice(0, 4)}`;
}

/** Desde cuándo aceptan movimientos las cuentas elegidas. Sin sus saldos todavía no se sabe. */
const latestOpening = (
  accounts: Account[] | undefined,
  { accountId, toAccountId }: CaptureValues,
): string | undefined =>
  accounts
    ?.filter(({ id }) => id === accountId || id === toAccountId)
    .map(({ openingDate }) => openingDate)
    .toSorted()
    .at(-1);

/** Por qué hay algo sin elegir en una plantilla que sí lo tenía. */
function archivedNotes(
  template: Template,
  values: CaptureValues,
  accounts: AccountName[],
  categories: Category[],
): string[] {
  const archived = <T extends { id: string; archived: boolean }>(list: T[], id: string | null) =>
    list.find((one) => one.id === id && one.archived);
  const notes: string[] = [];
  const from = archived(accounts, template.accountId);
  const to = archived(accounts, template.toAccountId);
  const category = archived(categories, template.categoryId);
  if (from && !values.accountId) notes.push(`La cuenta «${from.name}» está archivada. Elige otra.`);
  if (to && !values.toAccountId) notes.push(`La cuenta «${to.name}» está archivada. Elige otra.`);
  if (category && !values.categoryId) {
    notes.push(`La categoría «${category.name}» está archivada. Elige otra.`);
  }
  return notes;
}
