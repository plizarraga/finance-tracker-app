import { MAX_BODY_BYTES, PHOTO_SIDE, PHOTO_TYPE } from "contract";
import { photoBytes } from "./photo-url.ts";

/** El teléfono no pudo con la imagen; su mensaje es para la persona. */
export class PhotoError extends Error {}

/**
 * Lo que se puede elegir. Se nombran los tipos, sin `image/*` ni `image/heic`: así el iPhone convierte a JPEG las fotos
 * HEIC al entregarlas.
 */
export const PHOTO_FILES = "image/jpeg,image/png,image/webp";

/** De mejor a peor. Casi siempre alcanza con la primera: a este tamaño pesa unos 20 KB. */
const QUALITIES = [0.88, 0.75, 0.6, 0.4, 0.2];

const unreadable = () =>
  new PhotoError("No se pudo leer esa imagen. Prueba con otra, en JPG o PNG.");

const readAsUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(unreadable());
    reader.readAsDataURL(file);
  });

/** Con `<img>`, el navegador la gira como dice su EXIF: sus medidas ya son las de como se ve. */
async function openImage(file: File): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = await readAsUrl(file);
  await image.decode().catch(() => {
    throw unreadable();
  });
  return image;
}

/** El cuadrado del centro, en el tamaño y el formato que acepta la API, como dirección `data:`. */
export async function preparePhoto(file: File): Promise<string> {
  const image = await openImage(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  const side = Math.min(width, height);

  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIDE;
  canvas.height = PHOTO_SIDE;
  const context = canvas.getContext("2d");
  if (!context || !side) throw unreadable();
  // JPEG no tiene transparencia: sin fondo, la de un PNG saldría negra.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE);
  context.imageSmoothingQuality = "high";
  const from = [(width - side) / 2, (height - side) / 2, side, side] as const;
  context.drawImage(image, ...from, 0, 0, PHOTO_SIDE, PHOTO_SIDE);

  for (const quality of QUALITIES) {
    const url = canvas.toDataURL(PHOTO_TYPE, quality);
    if (photoBytes(url).length <= MAX_BODY_BYTES) return url;
  }
  throw unreadable();
}
