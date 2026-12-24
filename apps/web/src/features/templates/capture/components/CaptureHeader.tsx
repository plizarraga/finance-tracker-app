import { ChevronDown, Pencil } from "lucide-react";
import { BackButton } from "@/shared/components/BackButton";
import { Screen } from "@/shared/components/Screen";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { cn } from "@/shared/utils/cn";

type Props = {
  /** El de la plantilla, que se cambia tocándolo, o el tipo de movimiento. */
  title: string;
  isName: boolean;
  /** En la computadora el tipo es una fila: el título dice qué se hace. */
  desktopTitle: string;
  fallback: string;
  onClick: () => void;
};

/** El título de la captura, que también es un dato: tocarlo lo cambia. */
export function CaptureHeader({ title, isName, desktopTitle, fallback, onClick }: Props) {
  const isDesktop = useIsDesktop();
  const back = <BackButton fallback={fallback} />;
  if (isDesktop) {
    return (
      <Screen
        title={desktopTitle}
        back={back}
        heading={isName && <NameButton name={title} onClick={onClick} className="text-left" />}
      />
    );
  }
  return (
    <>
      <title>{`${title} · Finanzas`}</title>
      <header className="-mx-1 flex min-h-12 items-center">
        {back}
        <h1 className="flex min-w-0 flex-1 justify-center font-semibold">
          {isName ? (
            <NameButton name={title} onClick={onClick} className="justify-center px-2" />
          ) : (
            <button
              type="button"
              onClick={onClick}
              className="flex min-h-12 min-w-12 items-center justify-center gap-1.5 px-2 transition-opacity active:opacity-55"
            >
              <span className="line-clamp-2 leading-tight wrap-anywhere">{title}</span>
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.8}
              />
            </button>
          )}
        </h1>
        <span className="w-12 shrink-0" />
      </header>
    </>
  );
}

function NameButton(props: { name: string; onClick: () => void; className: string }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cn(
        "flex min-h-12 min-w-12 items-center gap-1.5 transition-opacity active:opacity-55",
        props.className,
      )}
    >
      <span className="line-clamp-2 leading-tight wrap-anywhere">
        {props.name}
        <span className="sr-only">, cambiar nombre</span>
        {/* El espacio duro lo deja junto a la última palabra si el nombre ocupa dos líneas. */}
        {"\u00a0"}
        <Pencil
          aria-hidden
          className="inline size-4 text-muted-foreground lg:size-[18px]"
          strokeWidth={1.8}
        />
      </span>
    </button>
  );
}
