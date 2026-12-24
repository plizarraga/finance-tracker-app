import { TriangleAlert } from "lucide-react";
import type { Expiry } from "../utils/expiry.ts";

/** El aviso en una línea: el icono lo distingue también sin color. */
export const ExpiryNotice = ({ text }: Pick<Expiry, "text">) => (
  <span className="font-medium whitespace-nowrap text-destructive">
    <TriangleAlert
      aria-hidden
      className="mr-1 inline size-[1.1em] align-[-0.15em]"
      strokeWidth={1.8}
    />
    {text}
  </span>
);
