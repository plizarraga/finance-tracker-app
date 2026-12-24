import { MAX_PUSH_DEVICES } from "contract";
import { ApiError } from "../../core/errors/api-error.ts";

export const notificationsUnavailable = () =>
  new ApiError(
    503,
    "notifications_unavailable",
    "Los avisos no están disponibles por ahora. Vuelve a intentar más tarde.",
  );

export const pushServiceNotSupported = () =>
  new ApiError(
    422,
    "push_service_not_supported",
    "Este navegador usa un servicio de avisos que la app no admite. Prueba con otro.",
  );

export const tooManyDevices = () =>
  new ApiError(
    422,
    "too_many_devices",
    `Ya tienes avisos en ${MAX_PUSH_DEVICES} dispositivos. Desactívalos en alguno para activarlos aquí.`,
  );

export const deviceNotActive = () =>
  new ApiError(409, "device_not_active", "Activa primero los avisos en este dispositivo.");

export const deviceExpired = () =>
  new ApiError(
    409,
    "device_expired",
    "Este dispositivo dejó de recibir avisos. Vuelve a activarlos.",
  );

export const pushFailed = () =>
  new ApiError(502, "push_failed", "El aviso no salió. Vuelve a intentar en unos minutos.");
