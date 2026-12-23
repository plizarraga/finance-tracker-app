import { X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_TEXT } from "../search-state.ts";

const WAIT_MS = 250;
const LABEL = "Buscar por nombre, categoría o cuenta";

type Props = {
  /** Lo que dice la dirección: el texto buscado o el nombre de la categoría o la cuenta. */
  value: string;
  focusOnOpen: boolean;
  onSearch: (text: string) => void;
};

export function SearchField({ value, focusOnOpen, onSearch }: Props) {
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  /** Lo último que este campo y la dirección tuvieron en común: distingue escribir de navegar. */
  const synced = useRef(value);

  const search = useEffectEvent((next: string) => {
    synced.current = next;
    onSearch(next);
  });
  const opened = useEffectEvent(() => {
    if (focusOnOpen) input.current?.focus({ preventScroll: true });
  });

  useEffect(() => opened(), []);

  // La dirección cambió desde fuera del campo: volver, o tocar una categoría.
  useEffect(() => {
    if (value === synced.current) return;
    synced.current = value;
    setText(value);
  }, [value]);

  useEffect(() => {
    if (text === synced.current) return;
    const timer = setTimeout(() => search(text), WAIT_MS);
    return () => clearTimeout(timer);
  }, [text]);

  function clear() {
    synced.current = "";
    setText("");
    onSearch("");
    input.current?.focus();
  }

  return (
    <div
      role="search"
      className="flex h-13 min-w-0 flex-1 items-center rounded-full bg-card pr-0.5 pl-[18px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
    >
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={LABEL}
        placeholder="Nombre, categoría o cuenta"
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => setText(event.target.value)}
        // «Buscar» en el teclado del teléfono lo guarda para dejar ver los resultados.
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-12 min-w-0 flex-1 text-ellipsis outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <Button variant="icon" aria-label="Borrar búsqueda" onClick={clear}>
          <X aria-hidden className="size-5" strokeWidth={1.8} />
        </Button>
      )}
    </div>
  );
}
