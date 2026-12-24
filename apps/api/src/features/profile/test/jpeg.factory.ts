import { PHOTO_SIDE } from "contract";

type Jpeg = { width: number; height: number; bytes: number };

const twoBytes = (value: number) => [value >> 8, value & 0xff];

/** Un JPEG inventado: sus partes en orden y un relleno en lugar de la imagen. `bytes` es lo que pesa completo. */
export function buildJpeg(overrides: Partial<Jpeg> = {}): Uint8Array<ArrayBuffer> {
  const { width, height, bytes } = {
    width: PHOTO_SIDE,
    height: PHOTO_SIDE,
    bytes: 2_000,
    ...overrides,
  };
  const start = [0xff, 0xd8];
  const jfif = [0xff, 0xe0, ...twoBytes(16), ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const frame = [
    0xff,
    0xc0,
    ...twoBytes(11),
    8,
    ...twoBytes(height),
    ...twoBytes(width),
    1,
    1,
    0x11,
    0,
  ];
  const scan = [0xff, 0xda, ...twoBytes(8), 1, 1, 0, 0, 63, 0];
  const head = [...start, ...jfif, ...frame, ...scan];
  const jpeg = new Uint8Array(bytes).fill(0x55);
  jpeg.set(head);
  jpeg.set([0xff, 0xd9], bytes - 2);
  return jpeg;
}
