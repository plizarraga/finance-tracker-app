/** Lo que contesta el Worker: el service worker nunca responde ahí con el `index.html`. */
export const SERVER_ROUTES = [/^\/api(\/|$)/, /^\/health(\/|$)/, /^\/assets(\/|$)/, /^\/mcp(\/|$)/];
