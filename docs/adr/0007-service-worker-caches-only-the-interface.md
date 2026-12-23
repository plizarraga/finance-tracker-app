# El service worker solo guarda la interfaz

El service worker guarda los archivos de la app y ninguna respuesta de la API. Guardarlas dejaría leer sin conexión, pero también dejaría saldos y movimientos en el disco del teléfono y podría mostrar un saldo viejo como si fuera el actual. Lo que la app guarda para registrar sin conexión no pasa por él: ver ADR 0011.

## Consecuencias

- El service worker responde cualquier navegación con `index.html`, salvo las rutas del servidor. Una ruta nueva fuera de `/api` se agrega a `apps/web/src/sw/server-routes.ts` y a `run_worker_first` en `wrangler.jsonc`; al proxy de Vite, solo si también existe en desarrollo (`/assets` no).
- La versión nueva espera a que la persona la acepte: recargar sola perdería lo que escribe.
