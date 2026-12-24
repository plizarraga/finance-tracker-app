import { type AuditTarget, jsonBoolean } from "../../core/audit/audit.ts";
import { ANSWER_RECONCILED } from "./answer-reconciled.ts";

/**
 * Lo que se respondió de una cuenta en un mes, y si cuadró. Sin la hora y con los pendientes en un orden fijo:
 * contestar lo mismo no cambia nada.
 */
export const ANSWER_AUDIT: AuditTarget = {
  type: "closing_answer",
  table: "closing_accounts ca",
  id: "month || '/' || account_id",
  state: `json_object('month', month, 'accountId', account_id, 'answeredCents', answered_cents,
    'answeredDate', answered_date, 'pendingIds', json((
      SELECT json_group_array(p.value)
      FROM (SELECT value FROM json_each(ca.pending_ids) ORDER BY value) AS p)),
    'reconciled', ${jsonBoolean(ANSWER_RECONCILED)}, 'reconciledDate', reconciled_date)`,
};
export const answerId = (month: string, accountId: string) => `${month}/${accountId}`;

/** Si el mes está cerrado y con qué saldo de cada cuenta. */
export const MONTH_AUDIT: AuditTarget = {
  type: "month_closing",
  table: "month_closings",
  id: "month",
  state: `json_object('closed', ${jsonBoolean("closed_at IS NOT NULL")}, 'accounts', (
    SELECT json_group_array(json_object('accountId', x.account_id, 'closedCents', x.closed_cents))
    FROM (SELECT ca.account_id, ca.closed_cents FROM closing_accounts ca
          WHERE ca.user_id = month_closings.user_id AND ca.month = month_closings.month
            AND ca.closed_cents IS NOT NULL
          ORDER BY ca.account_id) AS x))`,
};
