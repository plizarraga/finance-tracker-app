import { Search, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  label: string;
  /** Lo que se lee en el campo vacío, si `label` no cabe. */
  placeholder?: string;
  value: string;
  onChange: (text: string) => void;
  /** Si borrar todo no es lo mismo que dejar el campo vacío. */
  onClear?: () => void;
  maxLength?: number;
  focusOnOpen?: boolean;
};

/** Un buscador: su lupa, lo escrito y cómo borrarlo. Todos se ven como este. */
export function SearchField(props: Props) {
  const { label, placeholder = label, value, onChange, maxLength, focusOnOpen = false } = props;
  const { onClear = () => onChange("") } = props;
  const input = useRef<HTMLInputElement>(null);
  const opened = useEffectEvent(() => {
    if (focusOnOpen) input.current?.focus({ preventScroll: true });
  });
  useEffect(() => opened(), []);

  return (
    <div
      role="search"
      className="flex h-13 shrink-0 items-center gap-2.5 rounded-full bg-card pr-0.5 pl-[18px] text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
    >
      <Search aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        // «Buscar» en el teclado del teléfono lo guarda para dejar ver los resultados.
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-12 min-w-0 flex-1 text-ellipsis text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <Button
          type="button"
          variant="icon"
          aria-label="Borrar búsqueda"
          onClick={() => {
            onClear();
            input.current?.focus();
          }}
        >
          <X aria-hidden className="size-5" strokeWidth={1.8} />
        </Button>
      )}
    </div>
  );
}
