import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FormError } from "@/shared/components/FormError";
import { Section } from "@/shared/components/Section";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useCopy } from "../hooks/useCopy.ts";
import { LeaveGuard } from "./LeaveGuard.tsx";

type Copied = "address" | "token" | "header";

const ANNOUNCEMENTS: Record<Copied, string> = {
  address: "Dirección copiada",
  token: "Token copiado",
  header: "Valor copiado",
};

type Props = {
  token: string;
  /** A dónde va «Listo» si no hay pantalla anterior. */
  fallback: string;
  /** Reemplaza al de un asistente que ya está puesto: se cambia el valor, no se agrega otro conector. */
  isReplacement?: boolean;
};

/** Lo que hay que llevar al asistente. El token no se vuelve a ver: salir sin haberlo copiado pregunta antes. */
export function TokenSteps({ token, fallback, isReplacement = false }: Props) {
  const address = `${window.location.origin}/mcp`;
  const [isSaved, setIsSaved] = useState(false);
  const { copied, failed, copy } = useCopy<Copied>();
  const goBack = useGoBack(fallback);

  const copyToken = async (what: Copied, text: string) => {
    if (await copy(what, text)) setIsSaved(true);
  };

  const Steps = isReplacement ? ReplaceSteps : ConnectSteps;
  return (
    <div className="mt-3 flex flex-1 flex-col">
      <p className="px-2 text-secondary-foreground">
        Copia el token ahora: <strong className="font-semibold">solo se ve esta vez</strong>. Quien
        lo tenga puede ver tus cuentas, así que no lo compartas.
      </p>
      <Card className="mt-4">
        <Copyable
          label="Dirección"
          action="dirección"
          isCopied={copied === "address"}
          onCopy={() => void copy("address", address)}
        >
          {address}
        </Copyable>
        <Copyable
          label="Token"
          action="token"
          isCopied={copied === "token"}
          onCopy={() => void copyToken("token", token)}
          onManualCopy={() => setIsSaved(true)}
        >
          {token}
        </Copyable>
      </Card>
      <p role="status" className="sr-only">
        {copied && ANNOUNCEMENTS[copied]}
      </p>
      {failed && (
        <FormError message="No se pudo copiar. Mantén presionado el texto para copiarlo." />
      )}
      <Section title="En Claude">
        <Card>
          <ol className="list-decimal space-y-2 py-4 pl-5 text-secondary-foreground">
            <Steps>
              <Button
                className="mt-2 mb-1 flex bg-icon"
                aria-label={
                  copied === "header"
                    ? "Copiado: valor de Authorization"
                    : "Copiar valor de Authorization"
                }
                onClick={() => void copyToken("header", `Bearer ${token}`)}
              >
                {copied === "header" ? "Copiado" : "Copiar valor"}
              </Button>
            </Steps>
          </ol>
        </Card>
      </Section>
      <p className="mt-3 px-2 text-sm text-muted-foreground">
        En n8n u otro cliente MCP van la misma dirección y la misma cabecera.
      </p>
      <div className="mt-auto pt-6 md:mt-4">
        <Button variant="primary" className="mb-2" onClick={goBack}>
          Listo
        </Button>
      </div>
      {!isSaved && (
        <LeaveGuard
          title="¿Salir sin copiar el token?"
          consequence="No se vuelve a ver. Si te hace falta, tendrás que cambiarlo por otro."
          action="Salir sin copiarlo"
        />
      )}
    </div>
  );
}

const AUTHORIZATION = <code className="font-mono text-[15px]">Authorization</code>;

/** `children` es el botón que copia el valor de la cabecera. */
const ConnectSteps = ({ children }: { children: ReactNode }) => (
  <>
    <li>Abre Configuración, Conectores y agrega un conector personalizado.</li>
    <li>Pega la dirección.</li>
    <li>
      En «Request headers» agrega {AUTHORIZATION} con este valor; si te pide una «API key», pega
      solo el token y elige «Authorization: Bearer».
      {children}
    </li>
  </>
);

/** Igual, para un asistente que ya está puesto. */
const ReplaceSteps = ({ children }: { children: ReactNode }) => (
  <>
    <li>Abre Configuración, Conectores y edita el que ya tienes con esta dirección.</li>
    <li>
      En «Request headers» cambia el valor de {AUTHORIZATION} por este; si te pide una «API key»,
      pega solo el token y elige «Authorization: Bearer».
      {children}
    </li>
    <li>Si no te deja cambiarlo, quita el conector y agrégalo otra vez.</li>
  </>
);

type CopyableProps = {
  label: string;
  /** Lo que se copia, para quien no ve de qué fila es el botón. */
  action: string;
  isCopied: boolean;
  onCopy: () => void;
  onManualCopy?: () => void;
  children: ReactNode;
};

function Copyable(props: CopyableProps) {
  const { label, action, isCopied, onCopy, onManualCopy, children } = props;
  return (
    <div className="flex min-h-[67px] items-center gap-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p onCopy={onManualCopy} className="font-mono text-[15px] break-all select-all">
          {children}
        </p>
      </div>
      <Button
        // El ancho de «Copiado», para que el texto no se acomode de nuevo al tocarlo.
        className="min-w-26 bg-icon"
        aria-label={isCopied ? `Copiado: ${action}` : `Copiar ${action}`}
        onClick={onCopy}
      >
        {isCopied ? "Copiado" : "Copiar"}
      </Button>
    </div>
  );
}
