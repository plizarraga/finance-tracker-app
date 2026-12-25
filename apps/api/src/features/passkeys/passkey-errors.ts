import { ApiError } from "../../core/errors/api-error.ts";

export const lastPasskey = () =>
  new ApiError(422, "last_passkey", "Es la única que tienes. Crea otra para poder eliminarla.");

export const passkeyNotCreated = () =>
  new ApiError(400, "passkey_not_created", "No se creó la passkey. Vuelve a intentar.");

/** No dice por qué: si se eliminó, si venció el intento o si no se comprobó quién es. */
export const passkeyRejected = () =>
  new ApiError(401, "passkey_rejected", "No se usó la passkey. Vuelve a intentar.");
