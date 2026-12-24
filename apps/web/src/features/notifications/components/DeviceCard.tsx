import { useId, useSyncExternalStore } from "react";
import { errorMessage } from "@/core/http/client";
import { Card } from "@/shared/components/Card";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useSendTest, useSwitchDevice } from "../api/notifications.queries.ts";
import {
  askPermission,
  DeviceError,
  deviceSupport,
  hasPermission,
  onDeviceSupportChange,
} from "../device.ts";
import { DeviceHelp } from "./DeviceHelp.tsx";
import { RowError } from "./RowError.tsx";

const messageOf = (error: unknown) =>
  error instanceof DeviceError ? error.message : errorMessage(error);

type Props = {
  publicKey: string;
  deviceActive: boolean;
  /** Este navegador tiene una suscripción con la llave actual del servidor. */
  isSubscribed: boolean;
};

/** El interruptor de este dispositivo, con su aviso de prueba, o qué falta para poder usarlo. */
export function DeviceCard({ publicKey, deviceActive, isSubscribed }: Props) {
  const errorId = useId();
  const support = useSyncExternalStore(onDeviceSupportChange, deviceSupport);
  const isPermitted = useSyncExternalStore(onDeviceSupportChange, hasPermission);
  const switchDevice = useSwitchDevice({ publicKey, deviceActive });
  const sendTest = useSendTest();

  // Se anuncia si toma el lugar del interruptor que se acaba de tocar.
  if (support !== "ready")
    return (
      <div role={switchDevice.isError ? "alert" : undefined}>
        <DeviceHelp reason={support} />
      </div>
    );

  const { isPending, variables } = switchDevice;
  // El servidor solo sabe lo que se le dijo: sin permiso o sin suscripción aquí no llega nada.
  const isActive = deviceActive && isPermitted && isSubscribed;
  const isOn = isPending ? variables.isOn : isActive;
  const error = switchDevice.error ?? sendTest.error;

  function toggle(next: boolean) {
    sendTest.reset();
    switchDevice.mutate(next ? { isOn: true, permission: askPermission() } : { isOn: false });
  }
  function test() {
    switchDevice.reset();
    sendTest.mutate();
  }
  const saving = isOn ? "Activando…" : "Desactivando…";
  const saved = isOn ? "Llegan aunque la app esté cerrada." : "Aquí no llega ningún aviso.";

  return (
    <Card className="mt-3">
      <div>
        <SwitchRow
          label="Recibir en este dispositivo"
          detail={isPending ? saving : saved}
          checked={isOn}
          isBusy={isPending}
          errorId={error ? errorId : undefined}
          onChange={toggle}
        />
        <RowError id={errorId} message={error ? messageOf(error) : undefined} />
      </div>
      {isActive && !isPending && (
        <div>
          <button
            type="button"
            className="flex min-h-14 w-full items-center text-left font-medium text-primary transition-opacity active:opacity-55 disabled:opacity-55"
            disabled={sendTest.isPending}
            onClick={test}
          >
            {sendTest.isPending ? "Enviando…" : "Enviar uno de prueba"}
          </button>
          <p role="status" className="text-sm text-muted-foreground not-empty:pb-3">
            {sendTest.isSuccess && "Enviado. Llega en unos segundos."}
          </p>
        </div>
      )}
    </Card>
  );
}
