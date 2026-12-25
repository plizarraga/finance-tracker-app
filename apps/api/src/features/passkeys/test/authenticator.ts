import { toBase64Url } from "../../../core/web-push/base64url.ts";
import { ORIGIN } from "../../auth/test/auth.ts";

/** El AAGUID con el que se identifica 1Password. */
export const ONE_PASSWORD = "bada5566-a7aa-401f-bd96-45619a55120d";
const UNKNOWN = "00000000-0000-0000-0000-000000000000";

type Options = {
  /** Quién guarda la passkey. */
  aaguid?: string;
  /** Si pide Face ID, huella o código. Uno que no lo hace solo dice que alguien estaba ahí. */
  verifiesPerson?: boolean;
  /** El sitio en el que la persona cree estar. */
  origin?: string;
};
type Challenge = { challenge: string };

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const HAS_CREDENTIAL = 0x40;

const encoder = new TextEncoder();
const concat = (...parts: (Uint8Array | number[])[]) =>
  Uint8Array.from(parts.flatMap((part) => Array.from(part)));
const uint16 = (value: number) => [value >> 8, value & 0xff];
const sha256 = async (data: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", data));

/** Un autenticador de mentira que firma de verdad: guarda una passkey y responde como lo haría el navegador. */
export async function createAuthenticator({
  aaguid = UNKNOWN,
  verifiesPerson = true,
  origin = ORIGIN,
}: Options = {}) {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const point = new Uint8Array(
    (await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer,
  );
  const credentialId = crypto.getRandomValues(new Uint8Array(16));
  const id = toBase64Url(credentialId);
  const credential = { id, rawId: id, type: "public-key" as const };

  const clientData = (type: string, { challenge }: Challenge) =>
    encoder.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const authenticatorData = async (
    flags: number,
    verifies: boolean,
    rest: Uint8Array | number[] = [],
  ) =>
    concat(
      await sha256(encoder.encode(new URL(origin).hostname)),
      [flags | USER_PRESENT | (verifies ? USER_VERIFIED : 0)],
      // El contador de usos se queda en cero, como en las passkeys que se sincronizan.
      [0, 0, 0, 0],
      rest,
    );

  return {
    credentialId: id,
    create: async (options: Challenge) => {
      const attested = concat(
        Buffer.from(aaguid.replaceAll("-", ""), "hex"),
        uint16(credentialId.length),
        credentialId,
        coseKey(point),
      );
      return {
        ...credential,
        response: {
          clientDataJSON: toBase64Url(clientData("webauthn.create", options)),
          attestationObject: toBase64Url(
            attestationObject(await authenticatorData(HAS_CREDENTIAL, verifiesPerson, attested)),
          ),
          transports: ["internal"],
        },
      };
    },
    use: async (options: Challenge, { verifies = verifiesPerson } = {}) => {
      const data = await authenticatorData(0, verifies);
      const client = clientData("webauthn.get", options);
      const signature = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        keys.privateKey,
        concat(data, await sha256(client)),
      );
      return {
        ...credential,
        response: {
          clientDataJSON: toBase64Url(client),
          authenticatorData: toBase64Url(data),
          signature: toBase64Url(toDer(new Uint8Array(signature))),
        },
      };
    },
  };
}
export type Authenticator = Awaited<ReturnType<typeof createAuthenticator>>;

/** La llave como la guarda un autenticador (COSE, en CBOR): curva elíptica, ES256, P-256, y sus coordenadas. */
const coseKey = (point: Uint8Array) =>
  concat(
    [0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01],
    [0x21, 0x58, 0x20],
    point.slice(1, 33),
    [0x22, 0x58, 0x20],
    point.slice(33, 65),
  );

/** `{ fmt: "none", attStmt: {}, authData }` en CBOR. */
const attestationObject = (authData: Uint8Array) => {
  const text = (value: string) => concat([0x60 + value.length], encoder.encode(value));
  return concat(
    [0xa3],
    text("fmt"),
    text("none"),
    text("attStmt"),
    [0xa0],
    text("authData"),
    [0x59, ...uint16(authData.length)],
    authData,
  );
};

/** WebCrypto firma con los dos números pegados; WebAuthn los manda en DER. */
function toDer(signature: Uint8Array) {
  const integer = (bytes: Uint8Array) => {
    const start = bytes.findIndex((byte) => byte !== 0);
    const trimmed = bytes.slice(start);
    // Con el primer bit en uno se leería como negativo.
    const value = (trimmed[0] ?? 0) >= 0x80 ? concat([0], trimmed) : trimmed;
    return concat([0x02, value.length], value);
  };
  const body = concat(integer(signature.slice(0, 32)), integer(signature.slice(32)));
  return concat([0x30, body.length], body);
}
