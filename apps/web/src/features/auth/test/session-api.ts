import { passkeySignInSchema, signInSchema } from "contract";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, offline, stubApi } from "@/test/stub-api";

const SIGN_IN = "POST /auth/sign-in/email";
const PASSKEY_SIGN_IN = "POST /auth/passkey";

/** Una API con una sesión que se abre y se cierra. `session` se cambia a media prueba. */
export function sessionApi({ isSignedIn = false, isOnline = true } = {}) {
  const session = {
    isSignedIn,
    isOnline,
    /** Lo que responde al iniciarla. Se abre, salvo que sea un `fail()`. */
    signIn: (): unknown => undefined,
    /** Lo mismo, al entrar con una passkey. */
    signInWithPasskey: (): unknown => undefined,
  };
  const whenOnline =
    (handler: Handler): Handler =>
    (...sent) =>
      session.isOnline ? handler(...sent) : offline();
  const whenSignedIn = (handler: Handler) =>
    whenOnline((...sent) =>
      session.isSignedIn
        ? handler(...sent)
        : fail(401, "Inicia sesión para continuar.", "unauthorized"),
    );
  const screens: Record<string, Handler> = {
    ...signedInApi(),
    "/templates": () => ({ templates: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
  };
  const requests = stubApi({
    ...Object.fromEntries(
      Object.entries(screens).map(([path, handler]) => [path, whenSignedIn(handler)]),
    ),
    [SIGN_IN]: whenOnline(async (_query, body) => {
      signInSchema.parse(body);
      const answer = await session.signIn();
      session.isSignedIn = !(answer instanceof Response);
      return answer;
    }),
    "POST /auth/passkey/options": whenOnline(() => ({ challenge: "cmV0bw" })),
    [PASSKEY_SIGN_IN]: whenOnline(async (_query, body) => {
      passkeySignInSchema.parse(body);
      const answer = await session.signInWithPasskey();
      session.isSignedIn = !(answer instanceof Response);
      return answer;
    }),
    "POST /auth/sign-out": whenOnline(() => void (session.isSignedIn = false)),
  });
  return {
    session,
    signIns: () => requests.filter((request) => request === SIGN_IN),
    passkeySignIns: () => requests.filter((request) => request === PASSKEY_SIGN_IN),
  };
}
