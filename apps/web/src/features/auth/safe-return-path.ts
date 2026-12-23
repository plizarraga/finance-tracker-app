import { REGISTER_PATH } from "@/core/config/paths";

/** A dónde ir después de iniciar sesión: solo a una pantalla de esta app, nunca a otro sitio. */
export function safeReturnPath(next: string | null): string {
  if (!next?.startsWith("/")) return REGISTER_PATH;
  const url = new URL(next, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname === "/login") return REGISTER_PATH;
  return url.pathname + url.search;
}
