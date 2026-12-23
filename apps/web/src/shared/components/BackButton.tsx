import { ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/shared/hooks/useGoBack";

type Props = {
  fallback: string;
  /** Con una equis, para una tarea que se deja a medias. */
  isClose?: boolean;
};

/** Vuelve a la pantalla anterior o, si no hay, a `fallback`. */
export function BackButton({ fallback, isClose = false }: Props) {
  const Icon = isClose ? X : ChevronLeft;
  return (
    <Button variant="icon" aria-label={isClose ? "Cerrar" : "Volver"} onClick={useGoBack(fallback)}>
      <Icon aria-hidden className="size-6" strokeWidth={1.8} />
    </Button>
  );
}
