import { PHOTO_SIDE } from "contract";
import { vi } from "vite-plus/test";
import { signedInApi } from "@/test/signed-in-api";
import type { Handler } from "@/test/stub-api";

/** Bytes inventados: jsdom no los pinta, solo los lleva y los trae. */
export const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
export const NEW_PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 7, 8, 9]);

/** Cómo se ve una foto en la dirección de su imagen. */
export const photoSrc = (bytes: Uint8Array) =>
  `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;

/** La foto es adorno, sin rol ni nombre: se llega a ella por lo que la contiene. */
export const photoIn = (element: HTMLElement) => element.querySelector("img");

/** La foto de la persona, que cambia con lo que se manda, como en la API. `answers` hace que algo falle o tarde. */
export function photoApi(photo?: Uint8Array<ArrayBuffer>) {
  const saved = { photo };
  const answers: Record<"read" | "save" | "remove", Handler> = {
    read: () =>
      saved.photo && new Response(saved.photo, { headers: { "content-type": "image/jpeg" } }),
    save: (_query, body) => {
      saved.photo = body as Uint8Array<ArrayBuffer>;
    },
    remove: () => {
      saved.photo = undefined;
    },
  };
  const handlers: Record<string, Handler> = {
    ...signedInApi(),
    "/assistants": () => ({ assistants: [] }),
    "/passkeys": () => ({ passkeys: [] }),
    "/templates": () => ({ templates: [] }),
    "/profile/photo": (...args) => answers.read(...args),
    "PUT /profile/photo": (...args) => answers.save(...args),
    "DELETE /profile/photo": (...args) => answers.remove(...args),
  };
  return { saved, answers, handlers };
}

type Picture = {
  width?: number;
  height?: number;
  isReadable?: boolean;
  /** Lo que sale al comprimirla con esa calidad. */
  compress?: (quality: number) => Uint8Array;
};

/** jsdom no abre ni dibuja imágenes: esto responde por el navegador. Devuelve los recortes que se dibujaron. */
export function stubPicture({
  width = 400,
  height = 300,
  isReadable = true,
  compress = () => NEW_PHOTO,
}: Picture = {}) {
  const crops: { from: number[]; to: number[] }[] = [];
  const decode = async () => {
    if (!isReadable) throw new DOMException("No se puede leer", "EncodingError");
  };
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: decode,
  });
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(height);
  const context = {
    fillRect: () => {},
    drawImage: (_image: unknown, ...numbers: number[]) =>
      crops.push({ from: numbers.slice(0, 4), to: numbers.slice(4) }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (
    this: HTMLCanvasElement,
    type,
    quality = 1,
  ) {
    if (type !== "image/jpeg" || this.width !== PHOTO_SIDE || this.height !== PHOTO_SIDE)
      throw new Error(`No es la foto que se guarda: ${type} de ${this.width}×${this.height}`);
    return photoSrc(compress(quality));
  });
  return crops;
}
