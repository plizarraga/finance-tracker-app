type Props = { id: string; message: string | undefined };

/** Lo que falló al cambiar una fila, debajo de ella. Con su `id`, el control de la fila también lo describe. */
export function RowError({ id, message }: Props) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="pb-3 text-sm text-destructive">
      {message}
    </p>
  );
}
