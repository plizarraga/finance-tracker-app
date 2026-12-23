import { useState } from "react";

/** Copia al portapapeles y recuerda cuál de los textos (`What`) fue el último, o que no se pudo. */
export function useCopy<What extends string>() {
  const [copied, setCopied] = useState<What>();
  const [failed, setFailed] = useState(false);

  async function copy(what: What, text: string): Promise<boolean> {
    try {
      // Sin permiso, o fuera de https, el navegador no lo deja.
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setFailed(false);
      return true;
    } catch {
      setCopied(undefined);
      setFailed(true);
      return false;
    }
  }

  return { copied, failed, copy };
}
