import { type AuditTarget, jsonBoolean } from "../../core/audit/audit.ts";

/** Sin `last_used_at`: cambia solo, al registrar con ella. */
export const TEMPLATE_AUDIT: AuditTarget = {
  type: "template",
  table: "templates",
  id: "id",
  state: `json_object('type', type, 'name', name, 'cents', cents, 'accountId', account_id,
    'toAccountId', to_account_id, 'categoryId', category_id, 'note', note,
    'pinned', ${jsonBoolean("pinned")}, 'repeatMonths', repeat_months, 'anchorDay', anchor_day,
    'nextDate', next_date)`,
};
