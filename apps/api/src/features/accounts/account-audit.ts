import { type AuditTarget, jsonBoolean } from "../../core/audit/audit.ts";

export const ACCOUNT_AUDIT: AuditTarget = {
  type: "account",
  table: "accounts",
  id: "id",
  state: `json_object('name', name, 'kind', kind, 'openingCents', opening_cents,
    'openingDate', opening_date, 'earnsYield', ${jsonBoolean("earns_yield")}, 'sortOrder', sort_order,
    'statementDay', statement_day, 'archived', ${jsonBoolean("archived_at IS NOT NULL")})`,
};
