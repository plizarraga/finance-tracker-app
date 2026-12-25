import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import { api, ApiError, send } from "@/core/http/client";
import { thisDevice } from "../this-device.ts";

/** El navegador no la creó o no la usó: la persona canceló, se acabó el tiempo o no hay ninguna. */
const browserError = (message: string) =>
  new ApiError(400, { error: { code: "passkey_browser_error", message } });

/** Las opciones las arma Better Auth y pasan tal cual al navegador: la API no declara su forma. */
const optionsOf = async <T>(res: { json(): Promise<unknown> }) => (await res.json()) as T;

export async function signInWithPasskey(): Promise<void> {
  const res = await send(api.auth.passkey.options.$post());
  const optionsJSON = await optionsOf<PublicKeyCredentialRequestOptionsJSON>(res);
  const response = await startAuthentication({ optionsJSON }).catch(() => {
    throw browserError("No se usó la passkey. Vuelve a intentar.");
  });
  await send(api.auth.passkey.$post({ json: { response } }));
}

export async function createPasskey(): Promise<void> {
  const res = await send(api.passkeys.options.$post());
  const optionsJSON = await optionsOf<PublicKeyCredentialCreationOptionsJSON>(res);
  const response = await startRegistration({ optionsJSON }).catch((error: unknown) => {
    const isRepeated =
      error instanceof WebAuthnError && error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED";
    throw browserError(
      isRepeated
        ? "Ya tienes una passkey guardada ahí."
        : "No se creó la passkey. Vuelve a intentar.",
    );
  });
  await send(api.passkeys.$post({ json: { device: thisDevice(), response } }));
}

export async function deletePasskey(id: string): Promise<void> {
  await send(api.passkeys[":id"].$delete({ param: { id } }));
}
