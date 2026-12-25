import type { ApiErrorBody } from "contract";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "El correo o la contraseña no son correctos.",
  invalid_password: "La contraseña actual no es correcta.",
  session_not_fresh: "Vuelve a entrar para crear una passkey.",
};

/** Better Auth manda más códigos que estos: los que no tienen mensaje propio usan el de su estado. */
export const authError = (code?: string): Partial<ApiErrorBody["error"]> =>
  code ? { code, message: MESSAGES[code] } : {};
