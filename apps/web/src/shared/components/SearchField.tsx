import { Search, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

type Props = { label: string; value: string; onChange: (text: string) => void };

/** El campo que filtra una lista mientras se escribe. */
export function SearchField({ label, value, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      role="search"
      className="flex h-13 shrink-0 items-center gap-2.5 rounded-full border bg-card pr-0.5 pl-[18px] text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
    >
      <Search aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-12 min-w-0 flex-1 text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <Button
          type="button"
          variant="icon"
          aria-label="Borrar búsqueda"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X aria-hidden className="size-5" strokeWidth={1.8} />
        </Button>
      )}
    </div>
  );
}
