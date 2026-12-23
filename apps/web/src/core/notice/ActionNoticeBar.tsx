import { useActionNotice, useNoticeState } from "./ActionNoticeProvider.tsx";

const BUTTON =
  "h-12 shrink-0 rounded-full px-4 font-semibold text-notice-action transition-opacity active:opacity-55";

/** El aviso de lo último que se hizo, encima de la barra. */
export function ActionNoticeBar() {
  const notice = useActionNotice();
  const { current } = useNoticeState();
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+20px)] z-10 px-6"
    >
      {current && (
        <div
          data-bottom-bar
          className="pointer-events-auto mx-auto flex min-h-14 max-w-[432px] items-center justify-between rounded-[28px] bg-notice pr-1.5 pl-5 text-notice-foreground"
        >
          <span className="line-clamp-3 min-w-0 py-2 leading-[1.35] font-medium wrap-anywhere">
            {current.message}
          </span>
          {current.phase === "done" && (
            <button type="button" className={BUTTON} onClick={notice.undo}>
              Deshacer
            </button>
          )}
          {current.phase === "failed" && (
            <button
              type="button"
              className={BUTTON}
              onClick={current.canRetry ? notice.retry : notice.dismiss}
            >
              {current.canRetry ? "Reintentar" : "Cerrar"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
