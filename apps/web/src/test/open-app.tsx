import { render } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { App } from "@/app/App";
import { routes } from "@/app/router/routes";

/** Abre la app completa en una dirección. */
export function openApp(...history: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: history });
  render(<App router={router} />);
  return router;
}
