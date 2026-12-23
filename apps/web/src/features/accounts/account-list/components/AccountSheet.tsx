import type { Account } from "contract";
import { Archive } from "lucide-react";
import { useNavigate } from "react-router";
import { Sheet } from "@/components/ui/sheet";
import { accountMovementsPath } from "@/features/movements/movement-paths";
import { SheetAction } from "@/shared/components/SheetAction";
import { formatMoney } from "@/shared/utils/money";
import { accountLook } from "../../account-look.ts";
import { accountPath } from "../../account-paths.ts";

type Props = {
  account: Account;
  /** Pregunta si se archiva. */
  onArchive: () => void;
  onClose: () => void;
};

/** Lo que se puede hacer con una cuenta que no es de crédito. */
export function AccountSheet({ account, onArchive, onClose }: Props) {
  const navigate = useNavigate();
  const { id, name, balanceCents, archived } = account;
  // Con `replace`, volver regresa a Cuentas y no a la hoja.
  const go = (path: string) => void navigate(path, { replace: true });
  return (
    <Sheet
      title={name}
      subtitle={`${accountLook(account).detail} · ${formatMoney(balanceCents)}`}
      onClose={onClose}
    >
      <SheetAction label="Ver movimientos" onClick={() => go(accountMovementsPath(id))} />
      <SheetAction label="Editar cuenta" onClick={() => go(accountPath(id))} />
      {!archived && (
        <SheetAction
          label="Archivar cuenta"
          detail="Conserva sus movimientos"
          destructiveIcon={Archive}
          onClick={onArchive}
        />
      )}
    </Sheet>
  );
}
