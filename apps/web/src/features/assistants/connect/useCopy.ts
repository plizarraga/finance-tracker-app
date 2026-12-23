import { useState } from "react";

/** Copia al portapapeles y recuerda qué fue lo último, para anunciarlo, o que no se pudo. */
export function useCopy() {
  const [copied, setCopied] = useState("");
  const [failed, setFailed] = useState(false);

  async function copy(text: string, announcement: string): Promise<boolean> {
    try {
      // Sin permiso, o fuera de https, el navegador no lo deja.
      await navigator.clipboard.writeText(text);
      setCopied(announcement);
      setFailed(false);
      return true;
    } catch {
      setCopied("");
      setFailed(true);
      return false;
    }
  }

  return { copied, failed, copy };
}
