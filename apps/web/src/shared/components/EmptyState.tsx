/** Lo que se ve cuando todavía no hay nada que mostrar. */
export function EmptyState({ title, children }: { title: string; children: string }) {
  return (
    <div className="mt-10 px-2">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
