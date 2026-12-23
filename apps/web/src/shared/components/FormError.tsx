/** El hueco siempre está, para que el mensaje no mueva el botón de lugar al aparecer. */
export function FormError({ message }: { message: string | undefined }) {
  return (
    <p className="min-h-10 px-2 py-2 text-sm text-destructive">
      {message && <span role="alert">{message}</span>}
    </p>
  );
}
