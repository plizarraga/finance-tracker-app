import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/shared/hooks/useGoBack";

/** Vuelve a la pantalla anterior o, si no hay, a `fallback`. */
export function BackButton({ fallback }: { fallback: string }) {
  return (
    <Button variant="icon" aria-label="Volver" onClick={useGoBack(fallback)}>
      <ChevronLeft aria-hidden className="size-6" strokeWidth={1.8} />
    </Button>
  );
}
