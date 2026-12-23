import type { ReactNode } from "react";
import { Card } from "@/shared/components/Card";
import { type DeviceSupport, isAppleMobile } from "../device.ts";

/** Qué hacer cuando este dispositivo no puede recibir avisos. Toma el lugar del interruptor. */
export function DeviceHelp({ reason }: { reason: Exclude<DeviceSupport, "ready"> }) {
  if (reason === "blocked")
    return (
      <Help title="Los avisos están bloqueados">
        <p>
          {isAppleMobile()
            ? "Permítelos en Ajustes → Notificaciones → Finanzas y vuelve aquí."
            : "Permítelos en los ajustes de este sitio en tu navegador (el icono junto a la dirección) y vuelve aquí."}
        </p>
      </Help>
    );
  if (reason === "needs-install")
    return (
      <Help title="Primero agrega la app a tu inicio">
        <p>En iPhone y iPad los avisos solo llegan a la app instalada.</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Toca Compartir en tu navegador.</li>
          <li>Elige «Agregar a inicio».</li>
          <li>Abre Finanzas desde su icono y vuelve a esta pantalla.</li>
        </ol>
      </Help>
    );
  return (
    <Help title="Este navegador no recibe avisos">
      <p>Actualízalo o abre la app en otro.</p>
    </Help>
  );
}

function Help({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="mt-3 py-4">
      <div>
        <h2 className="font-medium">{title}</h2>
        <div className="mt-1 text-[15px] text-secondary-foreground">{children}</div>
      </div>
    </Card>
  );
}
