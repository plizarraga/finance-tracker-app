import { render } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { App } from "@/app/App";
import { routes } from "@/app/router/routes";

/** Abre la app completa en una dirección. Devuelve su router, y `unmount` para cerrarla. */
export function openApp(...history: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: history });
  const { unmount } = render(<App router={router} />);
  return Object.assign(router, { unmount });
}
