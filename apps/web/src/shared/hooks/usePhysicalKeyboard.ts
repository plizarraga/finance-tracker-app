import { useEffect, useEffectEvent } from "react";
import type { Key } from "@/shared/utils/keypad";

type Handlers = { onPress: (key: Key) => void; onEnter: () => void };

/** El teclado de la computadora escribe el monto, salvo con una hoja abierta. */
export function usePhysicalKeyboard({ onPress, onEnter }: Handlers) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) {
      return;
    }
    // La coma de los miles no se teclea aquí: se ignora, y «1,234» queda en $1,234.
    if (/^[0-9.]$/.test(event.key)) onPress(event.key as Key);
    else if (event.key === "Backspace") onPress("<");
    // Sobre un botón, Enter es ese botón.
    else if (event.key === "Enter" && !event.repeat && !isOnControl(event.target)) onEnter();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

const isOnControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest("button, a, input") !== null;
