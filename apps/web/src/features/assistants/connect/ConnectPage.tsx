import { BackButton } from "@/shared/components/BackButton";
import { Screen } from "@/shared/components/Screen";
import { ASSISTANTS_PATH } from "../assistant-paths.ts";
import { TokenOnce } from "../components/TokenOnce.tsx";
import { ConnectForm } from "./components/ConnectForm.tsx";

/** Da de alta un asistente y enseña su token. */
export const ConnectPage = () => (
  <TokenOnce
    title="Conecta tu asistente"
    announcement="Asistente conectado. Copia el token."
    fallback={ASSISTANTS_PATH}
  >
    {(onToken) => (
      <Screen title="Conectar asistente" back={<BackButton fallback={ASSISTANTS_PATH} isClose />}>
        <ConnectForm onToken={onToken} />
      </Screen>
    )}
  </TokenOnce>
);
