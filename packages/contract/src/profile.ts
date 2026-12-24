/** Lo más que recibe la API en una petición. La foto de perfil viaja sola, así que también es su tope. */
export const MAX_BODY_BYTES = 64 * 1024;

/** La foto de perfil es un cuadrado de este lado, en este formato. La prepara el teléfono y la API lo comprueba. */
export const PHOTO_SIDE = 256;
export const PHOTO_TYPE = "image/jpeg";
