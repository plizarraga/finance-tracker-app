import { PHOTO_SIDE } from "contract";

const START_OF_SCAN = 0xda;
/** Los marcadores que abren un cuadro (SOF) van de C0 a CF, menos estos tres, que son tablas. */
const NOT_A_FRAME = [0xc4, 0xc8, 0xcc];

const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && !NOT_A_FRAME.includes(marker);

/**
 * Si los bytes son un JPEG completo de `PHOTO_SIDE` por lado: recorre sus segmentos, donde viene el tamaño, hasta la
 * imagen. No la decodifica: eso lo hace el navegador, que aísla la imagen.
 */
export function isPhotoJpeg(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 2;
  if (end < 2 || view.getUint16(0) !== 0xffd8 || view.getUint16(end) !== 0xffd9) return false;

  let hasSize = false;
  // Cada segmento: FF, su marcador y su largo en dos bytes, que se cuentan en el largo.
  for (let at = 2; at + 9 <= end && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
    const marker = view.getUint8(at + 1);
    if (marker === START_OF_SCAN) return hasSize;
    if (isFrame(marker)) {
      hasSize = view.getUint16(at + 5) === PHOTO_SIDE && view.getUint16(at + 7) === PHOTO_SIDE;
      if (!hasSize) return false;
    }
  }
  return false;
}
