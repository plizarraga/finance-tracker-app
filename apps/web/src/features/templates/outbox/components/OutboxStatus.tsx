import { useEffect } from "react";
import { useSheet } from "@/shared/hooks/useSheet";
import { cn } from "@/shared/utils/cn";
import { statusLine } from "../queue-phrases.ts";
import { useOutbox } from "../useOutbox.ts";
import { isOutboxSheet, OutboxSheets } from "./OutboxSheets.tsx";

/** Debajo de «¿Qué registras?»: si hay red y cuánto falta por enviar. Con algo por enviar, abre la lista. */
export function OutboxStatus() {
  const { outbox, ...state } = useOutbox();
  const sheets = useSheet();
  const text = statusLine(state);
  const isRejected = state.queue.some(({ rejection }) => rejection);
  useEffect(() => () => outbox.dismissSent(), [outbox]);

  const content = text && (
    <>
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full",
          isRejected ? "bg-destructive" : state.isAllSent ? "bg-income" : "bg-warning",
        )}
      />
      <span>{text}</span>
    </>
  );
  const layout = "flex items-center gap-2 px-2 text-left text-[15px]";
  return (
    <>
      <div role="status">
        {state.queue.length > 0 ? (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => sheets.open("outbox")}
            className={cn(
              layout,
              "min-h-12 font-medium text-primary transition-opacity active:opacity-55",
            )}
          >
            {content}
          </button>
        ) : (
          text && <p className={cn(layout, "mt-1 min-h-6 text-secondary-foreground")}>{content}</p>
        )}
      </div>
      {isOutboxSheet(sheets.sheet) && <OutboxSheets sheets={sheets} queue={state.queue} />}
    </>
  );
}
