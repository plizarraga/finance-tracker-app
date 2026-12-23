import { ApiError } from "@/core/http/client";

/** Lo que la API le dice a un asistente, dicho a la persona. */
const MESSAGES: Record<string, string> = {
  assistant_revoked: "Ya está desconectado; para volver a usarlo, conecta otro.",
  movement_changed_later:
    "Este movimiento cambió después. Para no perder ese cambio, corrígelo desde Movimientos.",
};

/** Espera el cambio y, si la API lo rechaza con un mensaje pensado para un asistente, lo cambia por el de la persona. */
export async function inPlainWords<T>(change: Promise<T>): Promise<T> {
  try {
    return await change;
  } catch (error) {
    const message = error instanceof ApiError && MESSAGES[error.code];
    throw message ? new ApiError(error.status, { error: { code: error.code, message } }) : error;
  }
}
