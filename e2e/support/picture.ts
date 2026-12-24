import type { Page } from "@playwright/test";

const JPEG_PREFIX = "data:image/jpeg;base64,";
const fromUrl = (url: string) => Buffer.from(url.slice(JPEG_PREFIX.length), "base64");

/** Un JPEG de puro ruido: de lo que más pesa al comprimirse. */
export async function drawNoise(page: Page, side: number): Promise<Buffer> {
  const url = await page.evaluate((size) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Sin canvas");
    const image = context.createImageData(size, size);
    for (let i = 0; i < image.data.length; i++) {
      image.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/jpeg", 1);
  }, side);
  return fromUrl(url);
}

/**
 * Una foto vertical como la guarda un teléfono: acostada, de 500×300, con la orientación 6 de EXIF, que pide girarla un
 * cuarto a la derecha. Derecha mide 300×500: el cuadro del centro es rojo y verde arriba, azul y amarillo abajo, y lo que
 * sobra arriba y abajo es negro.
 */
export async function drawVerticalPhoto(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 500, height: 300 });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Sin canvas");
    const paint = (color: string, x: number, y: number, width: number, height: number) => {
      context.fillStyle = color;
      context.fillRect(x, y, width, height);
    };
    paint("#000", 0, 0, 500, 300);
    // Acostada, lo de arriba queda a la izquierda y lo de la izquierda, abajo.
    paint("#f00", 100, 150, 150, 150);
    paint("#0f0", 100, 0, 150, 150);
    paint("#00f", 250, 150, 150, 150);
    paint("#ff0", 250, 0, 150, 150);
    return canvas.toDataURL("image/jpeg", 0.95);
  });
  return withOrientation(fromUrl(url), 6);
}

/** Pone esa orientación en un segmento EXIF, justo después del inicio del JPEG. */
function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  // Un TIFF con un solo dato: la orientación (0x0112), un entero corto.
  const content = Buffer.concat([
    Buffer.from("Exif\0\0MM\0*"),
    Buffer.from("00000008" + "0001" + "0112" + "0003" + "00000001", "hex"),
    Buffer.from([0, orientation, 0, 0, 0, 0, 0, 0]),
  ]);
  const length = content.length + 2;
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, length >> 8, length & 0xff]), content]);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}
