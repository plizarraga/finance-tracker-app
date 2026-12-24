import type { AuditTarget } from "../../core/audit/audit.ts";
import { snapshotSql } from "../assistants/assistant-changes.ts";

export const MOVEMENT_AUDIT: AuditTarget = {
  type: "movement",
  table: "movements",
  id: "id",
  state: snapshotSql("movements"),
};
