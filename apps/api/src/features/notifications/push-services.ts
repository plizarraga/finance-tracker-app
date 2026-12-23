const HOSTS = new Set(["fcm.googleapis.com"]);
/** Con el punto: sin él pasaría un dominio ajeno que solo termina igual. */
const DOMAINS = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

/**
 * La dirección es de un servicio push conocido (Google, Apple, Mozilla o Windows). La manda el navegador y el Worker
 * le hace peticiones, así que cualquier otra le dejaría a alguien elegir a dónde.
 */
export function isPushService(endpoint: string): boolean {
  const { protocol, hostname, port, username, password } = new URL(endpoint);
  if (protocol !== "https:" || port || username || password) return false;
  return HOSTS.has(hostname) || DOMAINS.some((domain) => hostname.endsWith(domain));
}
