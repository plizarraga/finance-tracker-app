import type { AuditTarget } from "../../core/audit/audit.ts";

/** Nunca lleva la llave pública ni el id de la credencial: solo desde dónde se creó y quién la guarda. */
export const PASSKEY_AUDIT: AuditTarget = {
  type: "passkey",
  table: "passkey",
  id: "id",
  state: "json_object('device', device, 'aaguid', aaguid)",
};
