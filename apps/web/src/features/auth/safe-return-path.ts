const HOME = "/registrar";

/** A dónde ir después de iniciar sesión: solo a una pantalla de esta app, nunca a otro sitio. */
export function safeReturnPath(next: string | null): string {
  if (!next?.startsWith("/")) return HOME;
  const url = new URL(next, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname === "/login") return HOME;
  return url.pathname + url.search;
}
