import { type AuditTarget, jsonBoolean } from "../../core/audit/audit.ts";

/** Nunca lleva `token_hash`: de un token solo se dice cuál es, por su número, y cuándo caduca. */
export const ASSISTANT_AUDIT: AuditTarget = {
  type: "assistant",
  table: "assistants",
  id: "id",
  state: `json_object('name', name, 'timeZone', time_zone, 'canRecord', ${jsonBoolean("can_record")},
    'tokenVersion', token_version, 'expiresInDays', expires_in_days, 'expiresAt', expires_at,
    'connected', ${jsonBoolean("revoked_at IS NULL")})`,
  exists: "deleted_at IS NULL",
};
