import { z } from "zod";
import { idSchema } from "./ids.schema.ts";
import { PASSKEY_DEVICES } from "./passkeys.ts";

/** Lo que la pantalla enseña de una passkey. Nunca lleva la llave ni el id de la credencial. */
export const passkeySchema = z.strictObject({
  id: idSchema,
  /** Dónde está guardada, como «1Password». `null` si no se reconoce. */
  provider: z.string().nullable(),
  /** Desde dónde se creó. `null` si el navegador no lo dijo. */
  device: z.enum(PASSKEY_DEVICES).nullable(),
  createdAt: z.int(),
});
export type Passkey = z.infer<typeof passkeySchema>;

export const passkeyListSchema = z.strictObject({ passkeys: z.array(passkeySchema) });

/*
 * Lo que devuelve el navegador al crear y al usar una passkey (WebAuthn, «RegistrationResponseJSON» y
 * «AuthenticationResponseJSON»). No son estrictos: cada navegador agrega campos, y los que no se usan se quitan aquí.
 */
const credential = {
  id: z.string().min(1),
  rawId: z.string().min(1),
  type: z.literal("public-key"),
};

export const createPasskeySchema = z.strictObject({
  device: z.enum(PASSKEY_DEVICES).nullable(),
  response: z.object({
    ...credential,
    response: z.object({
      clientDataJSON: z.string(),
      attestationObject: z.string(),
      transports: z.array(z.string()).optional(),
    }),
  }),
});
export type NewPasskey = z.infer<typeof createPasskeySchema>;

export const passkeySignInSchema = z.strictObject({
  response: z.object({
    ...credential,
    response: z.object({
      clientDataJSON: z.string(),
      authenticatorData: z.string(),
      signature: z.string(),
      userHandle: z.string().optional(),
    }),
  }),
});
export type PasskeySignIn = z.infer<typeof passkeySignInSchema>;
