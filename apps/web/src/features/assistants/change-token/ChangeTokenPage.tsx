import { useState } from "react";
import { useParams } from "react-router";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { Screen } from "@/shared/components/Screen";
import { assistantPath } from "../assistant-paths.ts";
import { AssistantScreen } from "../components/AssistantScreen.tsx";
import { TokenSteps } from "../components/TokenSteps.tsx";
import { ChangeTokenForm } from "./components/ChangeTokenForm.tsx";

/** Cambia el token de un asistente y enseña el nuevo una sola vez. Vive solo en este estado, como al conectar. */
export function ChangeTokenPage() {
  const { id = "" } = useParams();
  const [token, setToken] = useState<string>();
  const fallback = assistantPath(id);
  return (
    <>
      {/* Ya está antes de que llegue el token: así el lector de pantalla dice que llegó. */}
      <p role="status" className="sr-only">
        {token && "Token cambiado. Copia el nuevo."}
      </p>
      {token ? (
        // Antes que los datos del asistente: si no cargan, el token se ve igual.
        <Screen title="Pega el token nuevo" back={<BackButton fallback={fallback} isClose />}>
          <TokenSteps token={token} fallback={fallback} isReplacement />
        </Screen>
      ) : (
        <AssistantScreen id={id} title="Cambiar token" fallback={fallback} isClose>
          {(assistant) =>
            assistant.revokedAt === null ? (
              <ChangeTokenForm assistant={assistant} onToken={setToken} />
            ) : (
              <EmptyState title="Este asistente ya está desconectado">
                Su token ya no sirve. Para volver a usarlo, conecta otro.
              </EmptyState>
            )
          }
        </AssistantScreen>
      )}
    </>
  );
}
