import type { Ref } from "react";

type Props = { children: string; id?: string; ref?: Ref<HTMLHeadingElement> };

/** Lo que se pregunta ahora. Recibe el foco cuando no hay un campo que lo reciba. */
export function StepHeading({ children, id, ref }: Props) {
  return (
    <h2
      ref={ref}
      id={id}
      tabIndex={-1}
      className="px-2 text-[28px] leading-tight font-semibold tracking-[-0.5px] text-heading outline-none wrap-anywhere"
    >
      {children}
    </h2>
  );
}
