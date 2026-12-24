import { screen } from "@testing-library/react";

/**
 * Anota los textos por los que pasan los botones con ese nombre, aunque duren un solo pintado. Lo que devuelve
 * deja de mirar y los da.
 */
export function watchButtons(name: RegExp): () => (string | null)[] {
  const seen = new Set<string | null>();
  const watch = new MutationObserver(() => {
    for (const one of screen.queryAllByRole("button", { name })) seen.add(one.textContent);
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    watch.disconnect();
    return [...seen];
  };
}
