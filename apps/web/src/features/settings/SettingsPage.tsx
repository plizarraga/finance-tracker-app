import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { useSignOut } from "@/features/auth/api/session.queries";
import { FormError } from "@/shared/components/FormError";
import { Screen } from "@/shared/components/Screen";

export function SettingsPage() {
  const signOut = useSignOut();
  const back = (
    <Button asChild variant="icon">
      <Link to="/cuentas" aria-label="Volver a Cuentas">
        <ChevronLeft aria-hidden strokeWidth={1.8} />
      </Link>
    </Button>
  );
  return (
    <Screen title="Ajustes" back={back}>
      <div className="mt-8">
        <Button className="px-6" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
          Cerrar sesión
        </Button>
        <FormError message={signOut.error ? errorMessage(signOut.error) : undefined} />
      </div>
    </Screen>
  );
}
