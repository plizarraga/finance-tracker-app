import type { AuditTarget } from "../../core/audit/audit.ts";

/** El id de un límite o de un corte en la bitácora: su tarjeta y su fecha. */
export const cardDateId = (accountId: string, date: string) => `${accountId}/${date}`;

export const CREDIT_LIMIT_AUDIT: AuditTarget = {
  type: "credit_limit",
  table: "credit_limits",
  id: "account_id || '/' || from_date",
  state: "json_object('accountId', account_id, 'fromDate', from_date, 'cents', cents)",
};

export const STATEMENT_AUDIT: AuditTarget = {
  type: "card_statement",
  table: "card_statements",
  id: "account_id || '/' || statement_date",
  state: `json_object('accountId', account_id, 'statementDate', statement_date,
    'bankCents', bank_cents, 'dueDate', due_date, 'minimumCents', minimum_cents)`,
};
