import { ExternalLink } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { FormError } from "@/shared/components/FormError";
import { Section } from "@/shared/components/Section";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useCopy } from "../hooks/useCopy.ts";
import { LeaveGuard } from "./LeaveGuard.tsx";

const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";
const CHATGPT_PLUGINS_URL = "https://chatgpt.com/plugins";

type Copied = "address" | "token";

const ANNOUNCEMENTS: Record<Copied, string> = {
  address: "Dirección copiada",
  token: "Token copiado",
};

type Props = {
  token: string;
  /** A dónde va «Listo» si no hay pantalla anterior. */
  fallback: string;
  /** Reemplaza al de un asistente que ya está puesto: en Claude hay que quitar antes su conector. */
  isReplacement?: boolean;
};

/** Lo que hay que llevar al asistente. El token no se vuelve a ver: salir sin haberlo copiado pregunta antes. */
export function TokenSteps({ token, fallback, isReplacement = false }: Props) {
  const address = `${window.location.origin}/mcp`;
  const [isSaved, setIsSaved] = useState(false);
  const { copied, failed, copy } = useCopy<Copied>();
  const goBack = useGoBack(fallback);

  const copyToken = async () => {
    if (await copy("token", token)) setIsSaved(true);
  };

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
          onCopy={() => void copyToken()}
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
          <ClaudeSteps isReplacement={isReplacement} />
        </Card>
      </Section>
      <Section title="En ChatGPT">
        <Card>
          <ChatGptSteps />
        </Card>
      </Section>
      <Section title="En Muse">
        <Card>
          <MuseSteps />
        </Card>
      </Section>
      <div className="mt-auto pt-6 md:mt-4 lg:mt-0">
        <Button variant="primary" className="mb-2" onClick={goBack}>
          Listo
        </Button>
      </div>
      {!isSaved && (
        <LeaveGuard
          title="¿Salir sin copiar el token?"
          consequence="No se vuelve a ver. Si te hace falta, vas a tener que cambiarlo por otro."
          action="Salir sin copiarlo"
        />
      )}
    </div>
  );
}

/** Claude no deja editar la autenticación de un conector guardado: cambiar el token es quitarlo y agregarlo otra vez. */
const ClaudeSteps = ({ isReplacement }: { isReplacement: boolean }) => (
  <Steps note="Después funciona también en la app de escritorio.">
    <li>
      Abre los conectores en la web de Claude, no en su app de escritorio.
      <WebLink href={CLAUDE_CONNECTORS_URL}>Abrir conectores</WebLink>
    </li>
    {isReplacement && <li>Quita el conector que ya tienes: su token no se puede editar.</li>}
    <li>Toca «+ Add» y «Add custom connector», pega la dirección y toca «Continue».</li>
    <li>En «Sign-in method» elige «API key», no OAuth, y pega solo el token.</li>
    <li>En «Send as» elige «Authorization: Bearer» y toca «Add».</li>
  </Steps>
);

const ChatGptSteps = () => (
  <Steps note="Después funciona también con Dot.">
    <li>
      Abre los plugins en la web de ChatGPT, no en su app de escritorio.
      <WebLink href={CHATGPT_PLUGINS_URL}>Abrir plugins</WebLink>
    </li>
    <li>Toca «+» y «Add custom MCP server», y pega la dirección.</li>
    <li>En la autenticación elige «API key», de tipo «Bearer».</li>
    <li>Pega solo el token en la ventana que se abre.</li>
  </Steps>
);

const MuseSteps = () => (
  <Steps>
    <li>Pídele en el chat conectar un servidor MCP y dale la dirección.</li>
    <li>Como autenticación responde «Bearer token».</li>
    <li>Pega solo el token en la pantalla segura que abre, nunca en el chat.</li>
  </Steps>
);

const Steps = ({ note, children }: { note?: string; children: ReactNode }) => (
  <div className="py-4 text-secondary-foreground">
    <ol className="list-decimal space-y-2 pl-5">{children}</ol>
    {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
  </div>
);

/** Abre en otra pestaña: aquí el token solo se ve una vez. */
const WebLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Button asChild className="mt-2 mb-1 flex w-fit bg-icon">
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLink aria-hidden className="size-4" strokeWidth={1.8} />
      <span className="sr-only">en otra pestaña</span>
    </a>
  </Button>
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
