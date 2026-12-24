import { ApiError } from "../../core/errors/api-error.ts";

export const invalidPhoto = () =>
  new ApiError(422, "invalid_photo", "Esa foto no se puede usar. Elige otra.");
