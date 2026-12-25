import { ApiError } from "../../core/errors/api-error.ts";

export const lastPasskey = () =>
  new ApiError(422, "last_passkey", "Es la única que tienes. Crea otra para poder eliminarla.");

export const passkeyNotCreated = () =>
  new ApiError(400, "passkey_not_created", "No se creó la passkey. Vuelve a intentar.");

export const sessionNotFresh = () =>
  new ApiError(403, "session_not_fresh", "Vuelve a entrar para crear una passkey.");

/** No dice de quién es: contesta igual si es de la misma persona. */
export const passkeyAlreadyExists = () =>
  new ApiError(409, "passkey_already_exists", "Esa passkey ya existe. Crea una nueva.");

/** No dice por qué: si se eliminó, si venció el intento o si no se comprobó quién es. */
export const passkeyRejected = () =>
  new ApiError(401, "passkey_rejected", "No se usó la passkey. Vuelve a intentar.");
