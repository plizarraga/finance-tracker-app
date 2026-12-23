import type { Account } from "contract";
import { useNavigate } from "react-router";
import { Sheet } from "@/components/ui/sheet";
import { accountMovementsPath } from "@/features/movements/movement-paths";
import { SheetAction } from "@/shared/components/SheetAction";
import { formatMoney } from "@/shared/utils/money";
import { accountLook } from "../../account-look.ts";
import { accountPath } from "../../account-paths.ts";

type Props = { account: Account; onClose: () => void };

/** Lo que se puede hacer con una cuenta que no es de crédito. */
export function AccountSheet({ account, onClose }: Props) {
  const navigate = useNavigate();
  const { id, name, balanceCents } = account;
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
    </Sheet>
  );
}
