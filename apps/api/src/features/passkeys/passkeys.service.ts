import type { D1Database } from "@cloudflare/workers-types";
import type { NewPasskey, PasskeySignIn } from "contract";
import type { Env } from "../../core/config/env.ts";
import { PASSKEY_PATHS } from "../auth/auth.ts";
import { callBetterAuth, readBetterAuth } from "../auth/better-auth-handler.ts";
import {
  lastPasskey,
  passkeyAlreadyExists,
  passkeyNotCreated,
  passkeyRejected,
  sessionNotFresh,
} from "./passkey-errors.ts";
import { deletePasskey } from "./passkeys.repository.ts";

const CREATION_ERRORS = {
  session_not_fresh: sessionNotFresh,
  passkey_already_exists: passkeyAlreadyExists,
};

export const creationOptions = (env: Env, request: Request) =>
  readBetterAuth(env, request, PASSKEY_PATHS.creationOptions, CREATION_ERRORS);

/** Lo que responde Better Auth si no acepta la respuesta del navegador, o el intento al que pertenece. */
const isRejection = ({ status }: Response) => status === 400 || status === 401;

export async function createPasskey(
  env: Env,
  request: Request,
  { device, response }: NewPasskey,
): Promise<Response> {
  const body = { response, ...(device && { name: device }) };
  const res = await callBetterAuth(env, request, PASSKEY_PATHS.create, body, CREATION_ERRORS);
  if (isRejection(res)) throw passkeyNotCreated();
  return res;
}

export const signInOptions = (env: Env, request: Request) =>
  readBetterAuth(env, request, PASSKEY_PATHS.signInOptions);

export async function signInWithPasskey(
  env: Env,
  request: Request,
  signIn: PasskeySignIn,
): Promise<Response> {
  const res = await callBetterAuth(env, request, PASSKEY_PATHS.signIn, signIn);
  if (isRejection(res)) throw passkeyRejected();
  return res;
}

/** Eliminar una que ya no está no es error. */
export async function removePasskey(db: D1Database, userId: string, id: string): Promise<void> {
  if (await deletePasskey(db, userId, id)) throw lastPasskey();
}
