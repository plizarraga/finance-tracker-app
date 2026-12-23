import { Delete } from "lucide-react";
import type { Key } from "../keypad.ts";

const KEYS: Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "<"];
const LABELS: Partial<Record<Key, string>> = { ".": "Punto decimal", "<": "Borrar" };

/** El teclado de montos. En una pantalla baja las teclas se encogen, nunca a menos de 52 px. */
export function Keypad({ onPress }: { onPress: (key: Key) => void }) {
  return (
    <div className="-mx-2 grid grid-cols-3">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={LABELS[key]}
          onClick={() => onPress(key)}
          // Sin esto la tecla se queda con el foco y Enter la repetiría en vez de guardar.
          onMouseDown={(event) => event.preventDefault()}
          className="flex h-[clamp(52px,8.1dvh,68px)] items-center justify-center rounded-2xl text-[28px] font-medium active:bg-segment"
        >
          {key === "<" ? <Delete aria-hidden className="size-7" strokeWidth={1.8} /> : key}
        </button>
      ))}
    </div>
  );
}
