import { useEffect, useEffectEvent, useRef, useState } from "react";
import { SearchField as Field } from "@/shared/components/SearchField";
import { useSheet } from "@/shared/hooks/useSheet";
import { SEARCH_HINT, SEARCH_LABEL } from "../../search-hint.ts";
import { MAX_TEXT } from "../search-state.ts";

const WAIT_MS = 250;

type Props = {
  /** Lo que dice la dirección: el texto buscado o el nombre de la categoría o la cuenta. */
  value: string;
  focusOnOpen: boolean;
  onSearch: (text: string) => void;
};

/** El buscador cuyo texto vive en la dirección: espera a que se deje de escribir para cambiarla. */
export function SearchField({ value, focusOnOpen, onSearch }: Props) {
  const [text, setText] = useState(value);
  /** Con una hoja abierta la dirección es la de la hoja: cambiarla la cerraría. Lo escrito espera. */
  const isWaiting = useSheet().sheet !== undefined;
  /** Lo último que este campo y la dirección tuvieron en común: distingue escribir de navegar. */
  const synced = useRef(value);

  const search = useEffectEvent((next: string) => {
    synced.current = next;
    onSearch(next);
  });

  // La dirección cambió desde fuera del campo: volver, o tocar una categoría.
  useEffect(() => {
    if (value === synced.current) return;
    synced.current = value;
    setText(value);
  }, [value]);

  useEffect(() => {
    if (isWaiting || text === synced.current) return;
    const timer = setTimeout(() => search(text), WAIT_MS);
    return () => clearTimeout(timer);
  }, [text, isWaiting]);

  function clear() {
    synced.current = "";
    setText("");
    onSearch("");
  }

  return (
    <Field
      label={SEARCH_LABEL}
      placeholder={SEARCH_HINT}
      maxLength={MAX_TEXT}
      focusOnOpen={focusOnOpen}
      value={text}
      onChange={setText}
      onClear={clear}
    />
  );
}
