import { useParams } from "react-router";
import { EmptyState } from "@/shared/components/EmptyState";
import { assistantPath } from "../assistant-paths.ts";
import { AssistantScreen } from "../components/AssistantScreen.tsx";
import { TokenOnce } from "../components/TokenOnce.tsx";
import { ChangeTokenForm } from "./components/ChangeTokenForm.tsx";

/** Cambia el token de un asistente y enseña el nuevo. */
export function ChangeTokenPage() {
  const { id = "" } = useParams();
  const fallback = assistantPath(id);
  return (
    <TokenOnce
      title="Pega el token nuevo"
      announcement="Token cambiado. Copia el nuevo."
      fallback={fallback}
      isReplacement
    >
      {(onToken) => (
        <AssistantScreen id={id} title="Cambiar token" fallback={fallback} isClose>
          {(assistant) =>
            assistant.revokedAt === null ? (
              <ChangeTokenForm assistant={assistant} onToken={onToken} />
            ) : (
              <EmptyState title="Este asistente ya está desconectado">
                Su token ya no sirve. Para volver a usarlo, conecta otro.
              </EmptyState>
            )
          }
        </AssistantScreen>
      )}
    </TokenOnce>
  );
}
