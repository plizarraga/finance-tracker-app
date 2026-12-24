import { type AuditTarget, jsonBoolean } from "../../core/audit/audit.ts";

export const CATEGORY_AUDIT: AuditTarget = {
  type: "category",
  table: "categories",
  id: "id",
  state: `json_object('name', name, 'kind', kind, 'essential', ${jsonBoolean("essential")},
    'archived', ${jsonBoolean("archived_at IS NOT NULL")})`,
};
