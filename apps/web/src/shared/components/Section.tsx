import { type ReactNode, useId } from "react";

type Props = { title: string; action?: ReactNode; children: ReactNode };

/** Un grupo con su título, arriba de su card. */
export function Section({ title, action, children }: Props) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-6">
      <header className="mb-2 flex items-center justify-between gap-3 px-2">
        <h2 id={id} className="text-[19px] leading-tight font-semibold text-heading">
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}
