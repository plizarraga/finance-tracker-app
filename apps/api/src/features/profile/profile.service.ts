import type { D1Database } from "@cloudflare/workers-types";
import { PHOTO_TYPE } from "contract";
import { isPhotoJpeg } from "./jpeg.ts";
import { invalidPhoto } from "./profile-errors.ts";
import { savePhoto } from "./profile.repository.ts";

type Upload = { type: string | undefined; bytes: ArrayBuffer };

/** Reemplaza la foto. Lo que dice la petición no basta: se revisan los bytes. */
export async function changePhoto(db: D1Database, userId: string, { type, bytes }: Upload) {
  if (type !== PHOTO_TYPE || !isPhotoJpeg(new Uint8Array(bytes))) throw invalidPhoto();
  await savePhoto(db, userId, bytes);
}
