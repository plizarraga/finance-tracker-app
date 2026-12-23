import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Notice } from "@/shared/components/Notice";

export function NotFoundPage() {
  return (
    <Notice title="Esta página no existe" message="Puede que la dirección esté mal escrita.">
      <Button asChild variant="primary">
        <Link to="/registrar">Ir a Registrar</Link>
      </Button>
    </Notice>
  );
}
