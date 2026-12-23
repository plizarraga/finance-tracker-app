import { expect, test } from "vite-plus/test";
import { fromBase64Url, toBase64Url } from "./base64url.ts";
import { encryptPush } from "./encrypt.ts";

/** El ejemplo de la sección 5 y del apéndice A del RFC 8291, tal cual. */
const RFC_8291 = {
  plaintext: "When I grow up, I want to be a watermelon",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  serverPublicKey:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  serverPrivateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

test("el cifrado da el resultado publicado en el RFC 8291", async () => {
  const { plaintext, auth, p256dh, salt, serverPublicKey, serverPrivateKey, body } = RFC_8291;

  const encrypted = await encryptPush({ p256dh, auth }, plaintext, {
    salt: fromBase64Url(salt),
    publicKey: serverPublicKey,
    privateKey: serverPrivateKey,
  });

  expect(toBase64Url(encrypted)).toBe(body);
});

test("el mismo texto se cifra distinto cada vez", async () => {
  const { plaintext, auth, p256dh } = RFC_8291;

  const first = await encryptPush({ p256dh, auth }, plaintext);
  const second = await encryptPush({ p256dh, auth }, plaintext);

  expect(toBase64Url(first)).not.toBe(toBase64Url(second));
});
