import { type ReactNode, useState } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { Screen } from "@/shared/components/Screen";
import { TokenSteps } from "./TokenSteps.tsx";

type Props = {
  /** El título al enseñar el token, y lo que dice el lector de pantalla cuando llega. */
  title: string;
  announcement: string;
  fallback: string;
  isReplacement?: boolean;
  /** La pantalla que lo pide. */
  children: (onToken: (token: string) => void) => ReactNode;
};

/**
 * Pide un token y lo enseña una sola vez. Vive en este estado y en ningún otro lado: ni en la dirección, ni en lo
 * guardado en el teléfono, ni en la caché. Al salir de la pantalla se pierde.
 */
export function TokenOnce({ title, announcement, fallback, isReplacement, children }: Props) {
  const [token, setToken] = useState<string>();
  return (
    <>
      {/* Ya está antes de que llegue el token: así el lector de pantalla dice que llegó. */}
      <p role="status" className="sr-only">
        {token && announcement}
      </p>
      {token ? (
        <Screen title={title} back={<BackButton fallback={fallback} isClose />}>
          <TokenSteps token={token} fallback={fallback} isReplacement={isReplacement} />
        </Screen>
      ) : (
        children(setToken)
      )}
    </>
  );
}
