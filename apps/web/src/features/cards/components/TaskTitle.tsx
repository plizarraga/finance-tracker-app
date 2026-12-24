import { useIsDesktop } from "@/shared/hooks/useMediaQuery";

type Props = {
  title: string;
  children?: string;
  /** Lo que queda en la computadora, donde el título lo pone `CardTask` y la explicación va en la fila del monto. */
  onDesktop?: string;
};

/** Qué se pregunta y, debajo, de dónde sale la respuesta. */
export function TaskTitle({ title, children, onDesktop }: Props) {
  if (useIsDesktop()) {
    return (
      onDesktop && <p className="mt-3 px-2 text-pretty text-secondary-foreground">{onDesktop}</p>
    );
  }
  return (
    <div className="mt-1 px-2">
      <title>{`${title} · Finanzas`}</title>
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.5px] wrap-anywhere text-heading">
        {title}
      </h1>
      {children && (
        <p className="mt-1.5 leading-[1.35] text-pretty wrap-anywhere text-secondary-foreground">
          {children}
        </p>
      )}
    </div>
  );
}
