import { useState } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { Screen } from "@/shared/components/Screen";
import { ASSISTANTS_PATH } from "../assistant-paths.ts";
import { TokenSteps } from "../components/TokenSteps.tsx";
import { ConnectForm } from "./components/ConnectForm.tsx";

/**
 * Da de alta un asistente y enseña su token una sola vez. El token vive en este estado y en ningún otro lado: ni en la
 * dirección, ni en lo guardado en el teléfono, ni en la caché. Al salir de la pantalla se pierde.
 */
export function ConnectPage() {
  const [token, setToken] = useState<string>();
  return (
    <Screen
      title={token ? "Conecta tu asistente" : "Conectar asistente"}
      back={<BackButton fallback={ASSISTANTS_PATH} isClose />}
    >
      {/* Ya está antes de que llegue el token: así el lector de pantalla dice que llegó. */}
      <p role="status" className="sr-only">
        {token && "Asistente conectado. Copia el token."}
      </p>
      {token ? (
        <TokenSteps token={token} fallback={ASSISTANTS_PATH} />
      ) : (
        <ConnectForm onToken={setToken} />
      )}
    </Screen>
  );
}
