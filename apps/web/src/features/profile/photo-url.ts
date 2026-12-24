import { PHOTO_TYPE } from "contract";

const PREFIX = `data:${PHOTO_TYPE};base64,`;

/*
 * En la app la foto es una dirección `data:`: la CSP no permite `blob:`, y así también se guarda en el teléfono.
 * Se convierte letra por letra: pasar todos los bytes de una vez a `fromCharCode` rebasa sus argumentos.
 */

export const isPhotoUrl = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith(PREFIX);

export const photoUrl = (bytes: ArrayBuffer): string =>
  PREFIX + btoa(Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join(""));

export const photoBytes = (url: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(url.slice(PREFIX.length)), (letter) => letter.charCodeAt(0));
