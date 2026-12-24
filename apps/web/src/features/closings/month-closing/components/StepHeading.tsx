import type { Ref } from "react";
import { ScreenTitle } from "@/shared/components/ScreenTitle";

type Props = { children: string; id?: string; ref?: Ref<HTMLHeadingElement> };

/** Lo que se pregunta ahora. Recibe el foco cuando no hay un campo que lo reciba. */
export function StepHeading({ children, id, ref }: Props) {
  return (
    <ScreenTitle as="h2" ref={ref} id={id} tabIndex={-1} className="px-2 outline-none">
      {children}
    </ScreenTitle>
  );
}
