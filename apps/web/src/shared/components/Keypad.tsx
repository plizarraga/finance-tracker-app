import { Delete } from "lucide-react";
import { useState } from "react";
import { usePhysicalKeyboard } from "@/shared/hooks/usePhysicalKeyboard";
import { type Key, pressKey } from "@/shared/utils/keypad";

const KEYS: Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "<"];
const LABELS: Partial<Record<Key, string>> = { ".": "Punto decimal", "<": "Borrar" };

type Props = {
  /** Tal como se teclea: «845.». */
  amount: string;
  onChange: (amount: string) => void;
  /** Enter, en el teclado de la computadora. */
  onEnter: () => void;
  isDisabled?: boolean;
};

/**
 * El teclado de montos, que también escucha al de la computadora. En una pantalla baja las teclas se encogen,
 * nunca a menos de 52 px.
 */
export function Keypad({ amount, onChange, onEnter, isDisabled = false }: Props) {
  // El monto que ya venía se reemplaza con el primer número, como en una calculadora.
  const [isTyping, setIsTyping] = useState(false);

  function press(key: Key) {
    if (isDisabled) return;
    onChange(pressKey(isTyping || key === "<" ? amount : "", key));
    setIsTyping(true);
  }

  usePhysicalKeyboard({ onPress: press, onEnter });

  return (
    <div className="-mx-2 grid grid-cols-3">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={LABELS[key]}
          onClick={() => press(key)}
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
