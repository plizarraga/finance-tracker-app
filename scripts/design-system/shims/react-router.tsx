import type { ComponentProps, MouseEvent } from "react";
import { useScene } from "../scene.tsx";

export function useLocation() {
  const { entries } = useScene();
  const last = entries[entries.length - 1]!;
  return { ...last, hash: "" };
}
export const useNavigate = () => useScene().go;

/** A un archivo o a otro sitio es un enlace normal; a una ruta de la app, solo cambia la escena. */
const isReal = (to: string) => /^(https?:|#|\.)|\.html(\?|#|$)/.test(to);

type LinkProps = Omit<ComponentProps<"a">, "href"> & {
  to: string;
  state?: unknown;
  replace?: boolean;
};
export function Link({ to, state, replace, onClick, children, ...props }: LinkProps) {
  const { go } = useScene();
  return (
    <a
      {...props}
      href={to}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (isReal(to) || event.defaultPrevented) return;
        event.preventDefault();
        go(to, { state, replace });
      }}
    >
      {children}
    </a>
  );
}
