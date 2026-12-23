/** Qué se pregunta y, debajo, de dónde sale la respuesta. */
export function TaskTitle({ title, children }: { title: string; children?: string }) {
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
