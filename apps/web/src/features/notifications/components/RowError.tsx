/** Lo que falló al cambiar una fila, debajo de ella. */
export function RowError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="pb-3 text-sm text-destructive">
      {message}
    </p>
  );
}
