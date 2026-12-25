import type { D1Database } from "@cloudflare/workers-types";
import type { BetterAuthOptions } from "better-auth";
import type { DBAdapter } from "better-auth/adapters";
import { APIError } from "better-auth/api";
import { insertPasskey, type VerifiedPasskey } from "./passkeys.repository.ts";

type CreateAdapter = (options: BetterAuthOptions) => DBAdapter;

/**
 * El adaptador de Better Auth, con una sola diferencia: el alta de una passkey la escribe la app. El plugin la guardaría
 * por su cuenta, en otra sentencia; así va en el mismo `batch` que su bitácora (ADR 0014) y con un id como los demás.
 */
export const withAuditedPasskeys =
  (db: D1Database, createAdapter: CreateAdapter): CreateAdapter =>
  (options) => {
    const adapter = createAdapter(options);
    const create = async (input: { model: string; data: object }) => {
      if (input.model !== "passkey") return adapter.create(input);
      const id = crypto.randomUUID();
      const isNew = await insertPasskey(db, id, input.data as VerifiedPasskey);
      // Un error de Better Auth, para que el plugin lo deje pasar. Lo traduce `createPasskey`.
      if (!isNew) throw new APIError("CONFLICT", { code: "PASSKEY_ALREADY_EXISTS" });
      return { ...input.data, id };
    };
    return { ...adapter, create: create as DBAdapter["create"] };
  };
