import { ApiError } from "@/core/http/client";

/**
 * Un alta que se puede reintentar. Si el `id` ya se usó, un intento anterior sí llegó y después se corrigió
 * algo: se corrige lo que quedó guardado, en vez de crear otro o de atorarse.
 */
export async function createOrEdit(create: () => Promise<unknown>, edit: () => Promise<unknown>) {
  try {
    await create();
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "id_already_used")) throw error;
    await edit();
  }
}
