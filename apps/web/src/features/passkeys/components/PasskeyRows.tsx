import { localDate, type Passkey } from "contract";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { RowText } from "@/shared/components/RowText";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { briefDate } from "@/shared/utils/dates";

type Props = {
  passkeys: Passkey[];
  /** El id de la que se está eliminando. */
  removing: string | undefined;
  onRemove: (id: string) => void;
};

const nameOf = ({ provider }: Passkey) => provider ?? "Passkey";

/** Una fila por passkey: dónde está guardada y desde dónde se creó. La última no se puede eliminar. */
export function PasskeyRows({ passkeys, removing, onRemove }: Props) {
  const today = useToday();
  const { sheet, open, close, closeThen } = useSheet();
  const toRemove = passkeys.find(({ id }) => id === sheet);
  const isOnly = passkeys.length === 1;

  function detailOf({ device, createdAt }: Passkey) {
    const date = briefDate(localDate(new Date(createdAt)), today);
    return device ? `Creada en ${device} · ${date}` : date;
  }

  return (
    <>
      <Card as="ul" className="mt-4">
        {passkeys.map((passkey) => (
          <li key={passkey.id} className="flex min-h-18 items-center gap-3">
            <RowText title={nameOf(passkey)} detail={detailOf(passkey)} />
            {!isOnly && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Eliminar ${nameOf(passkey)}`}
                className="min-h-12 flex-none text-md font-medium text-destructive transition-opacity active:opacity-55 disabled:opacity-55"
                disabled={removing !== undefined}
                onClick={() => open(passkey.id)}
              >
                {removing === passkey.id ? "Eliminando…" : "Eliminar"}
              </button>
            )}
          </li>
        ))}
      </Card>
      {isOnly && (
        <p className="mt-2 px-2 text-sm text-muted-foreground">
          Es la única que tienes. Crea otra para poder eliminarla.
        </p>
      )}
      {toRemove && (
        <ConfirmSheet
          title={`¿Eliminar «${nameOf(toRemove)}»?`}
          consequence={`Ya no vas a poder entrar con ella. En ${toRemove.provider ?? "tu dispositivo"} se borra aparte.`}
          action="Eliminar passkey"
          onConfirm={() => closeThen(() => onRemove(toRemove.id))}
          onClose={close}
        />
      )}
    </>
  );
}
