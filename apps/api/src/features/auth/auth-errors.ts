import type { ApiErrorBody } from "contract";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "El correo o la contraseña no son correctos.",
  passkey_required: "Tu cuenta entra con passkey. Usa el botón de arriba.",
  invalid_password: "La contraseña actual no es correcta.",
};

/** Better Auth manda más códigos que estos: los que no tienen mensaje propio usan el de su estado. */
export const authError = (code?: string): Partial<ApiErrorBody["error"]> =>
  code ? { code, message: MESSAGES[code] } : {};
