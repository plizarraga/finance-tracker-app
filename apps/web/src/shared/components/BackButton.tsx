import { ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";

type Props = {
  fallback: string;
  /** Con una equis, para una tarea que se deja a medias. En la computadora todos los formularios llevan la flecha. */
  isClose?: boolean;
};

/** Vuelve a la pantalla anterior o, si no hay, a `fallback`. */
export function BackButton({ fallback, isClose = false }: Props) {
  const showsClose = !useIsDesktop() && isClose;
  const Icon = showsClose ? X : ChevronLeft;
  return (
    <Button
      variant="icon"
      aria-label={showsClose ? "Cerrar" : "Volver"}
      onClick={useGoBack(fallback)}
    >
      <Icon aria-hidden className="size-6" strokeWidth={1.8} />
    </Button>
  );
}
