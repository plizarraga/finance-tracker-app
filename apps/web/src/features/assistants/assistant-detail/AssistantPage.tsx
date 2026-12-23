import { useParams } from "react-router";
import { ASSISTANTS_PATH } from "../assistant-paths.ts";
import { AssistantScreen } from "../components/AssistantScreen.tsx";
import { AssistantForm } from "./components/AssistantForm.tsx";
import { DisconnectedAssistant } from "./components/DisconnectedAssistant.tsx";

/** Un asistente: su nombre, su token, lo que ha hecho y desconectarlo o, ya desconectado, eliminarlo. */
export function AssistantPage() {
  const { id = "" } = useParams();
  return (
    <AssistantScreen id={id} fallback={ASSISTANTS_PATH}>
      {(assistant) =>
        assistant.revokedAt === null ? (
          <AssistantForm key={id} assistant={assistant} />
        ) : (
          <DisconnectedAssistant assistant={assistant} />
        )
      }
    </AssistantScreen>
  );
}
