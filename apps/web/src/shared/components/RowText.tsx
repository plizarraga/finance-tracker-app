/** Lo de la izquierda en una fila: un nombre y, debajo, su detalle. Un nombre largo usa dos renglones. */
export function RowText({ title, detail }: { title: string; detail?: string | undefined }) {
  return (
    <span className="min-w-0 py-2 wrap-anywhere">
      <span className="line-clamp-2 leading-[1.35] font-medium">{title}</span>
      {detail && <span className="line-clamp-2 text-sm text-muted-foreground">{detail}</span>}
    </span>
  );
}
