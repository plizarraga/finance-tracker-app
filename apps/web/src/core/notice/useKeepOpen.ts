import { type FocusEvent, useEffect, useLayoutEffect, useRef } from "react";
import { useActionNotice } from "./ActionNoticeProvider.tsx";

/**
 * Lo que retiene el aviso: el puntero o el dedo encima, el foco del teclado, o la app en segundo plano. El foco que
 * deja un toque no cuenta: en el teléfono se quedaría ahí para siempre.
 */
export function useKeepOpen() {
  const notice = useActionNotice();
  const ref = useRef<HTMLDivElement>(null);

  // El botón que tenía el foco pudo irse al cambiar el aviso, y entonces no hay `blur` que lo diga.
  useLayoutEffect(() => {
    if (!ref.current?.contains(document.activeElement)) notice.keepOpen("focus", false);
  });

  // Con eventos del navegador y no de React: el suyo se pierde si el aviso sale bajo un puntero quieto, donde
  // estaba un botón que se fue.
  useEffect(() => {
    const card = ref.current;
    const enter = () => notice.keepOpen("pointer", true);
    const leave = () => notice.keepOpen("pointer", false);
    card?.addEventListener("pointerenter", enter);
    card?.addEventListener("pointerleave", leave);
    return () => {
      card?.removeEventListener("pointerenter", enter);
      card?.removeEventListener("pointerleave", leave);
    };
  }, [notice]);

  useEffect(() => {
    const check = () => notice.keepOpen("hidden", document.visibilityState === "hidden");
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      // Al irse el aviso tampoco llegan `pointerleave` ni `blur`: el que sigue empieza sin nada que lo retenga.
      for (const reason of ["hidden", "pointer", "focus"] as const) notice.keepOpen(reason, false);
    };
  }, [notice]);

  return {
    ref,
    onFocus: ({ target }: FocusEvent) => notice.keepOpen("focus", target.matches(":focus-visible")),
    onBlur: () => notice.keepOpen("focus", false),
  };
}
