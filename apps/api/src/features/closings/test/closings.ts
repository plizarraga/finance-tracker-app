import {
  type AccountCheckResult,
  type checkAccountSchema,
  type Closing,
  closingListSchema,
  closingSchema,
} from "contract";
import type { z } from "zod";
import type { Failure, TestClient } from "../../../test/client.ts";

/** Lo que se contesta al comprobar una cuenta. */
export type CheckBody = z.input<typeof checkAccountSchema>;

/** Los cierres de mes de una persona, por la API. */
export const createClosings = ({ call }: TestClient) => ({
  check: (month: string, accountId: string, body: CheckBody) =>
    call<AccountCheckResult>("PUT", `/closings/${month}/accounts/${accountId}`, body),
  get: async (month: string) => closingSchema.parse((await call("GET", `/closings/${month}`)).body),
  close: (month: string, today: string) =>
    call<Closing & Failure>("POST", `/closings/${month}/close`, { today }),
  reopen: (month: string) => call<Closing & Failure>("POST", `/closings/${month}/reopen`),
  list: async () => closingListSchema.parse((await call("GET", "/closings")).body).closings,
});
