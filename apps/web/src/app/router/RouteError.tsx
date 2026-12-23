import { Button } from "@/components/ui/button";
import { Notice } from "@/shared/components/Notice";

declare global {
  interface Window {
    /** Lo define `public/recovery.js`: quita el service worker y recarga. */
    reloadFresh: () => void;
  }
}

/** Una pantalla que falló o que no cargó, casi siempre porque hubo un despliegue con la app abierta. */
export function RouteError() {
  return (
    <Notice title="Algo falló" message="Recarga para seguir con la versión más reciente.">
      <Button variant="primary" onClick={() => window.reloadFresh()}>
        Recargar
      </Button>
    </Notice>
  );
}
