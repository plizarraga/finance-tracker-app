import { createPasskeySchema, type NewPasskey, type Passkey } from "contract";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildPasskey } from "./passkey.factory.ts";

const CREATION_OPTIONS = {
  challenge: "cmV0bw",
  rp: { id: "localhost", name: "Finanzas" },
  user: { id: "cGVyc29uYQ", name: "prueba@example.com", displayName: "Prueba" },
  pubKeyCredParams: [{ type: "public-key", alg: -7 }],
};

/**
 * Las passkeys de la persona, que cambian con lo que se manda, como en la API. `answers` se cambia a media prueba para
 * que algo falle o tarde.
 */
export function passkeyApi(passkeys: Passkey[] = []) {
  const saved = { passkeys, isSignedIn: true };
  const created: NewPasskey[] = [];
  const answers: Record<"list" | "options" | "create" | "remove", Handler> = {
    list: () => ({ passkeys: saved.passkeys }),
    options: () => CREATION_OPTIONS,
    create: (_query, body) => {
      const { device } = createPasskeySchema.parse(body);
      saved.passkeys = [...saved.passkeys, buildPasskey({ id: testId(99), device })];
    },
    remove: (_query, _body, id) => {
      saved.passkeys = saved.passkeys.filter((one) => one.id !== id);
    },
  };
  const base = signedInApi();
  const requests = stubApi({
    ...base,
    "/session": (...args) =>
      saved.isSignedIn ? base["/session"](...args) : fail(401, "Sin sesión.", "unauthorized"),
    "/templates": () => ({ templates: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/assistants": () => ({ assistants: [] }),
    "/passkeys": (...args) => answers.list(...args),
    "POST /passkeys/options": (...args) => answers.options(...args),
    "POST /passkeys": (...args) => {
      created.push(createPasskeySchema.parse(args[1]));
      return answers.create(...args);
    },
    "DELETE /passkeys/:id": (...args) => answers.remove(...args),
    "POST /auth/sign-out": () => void (saved.isSignedIn = false),
  });
  return { requests, answers, saved, created };
}
