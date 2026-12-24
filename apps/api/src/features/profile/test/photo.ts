import type { TestClient } from "../../../test/client.ts";

const PATH = "/profile/photo";

/** La foto de perfil de esa persona, por la API. */
export const photoOf = (client: TestClient) => ({
  save: (bytes: Uint8Array, type = "image/jpeg") => client.upload(PATH, bytes, type),
  remove: () => client.call("DELETE", PATH),
  read: () => client.download(PATH),
  /** Los bytes guardados. `undefined` si no hay foto. */
  bytes: async () => {
    const res = await client.download(PATH);
    return res.status === 204 ? undefined : new Uint8Array(await res.arrayBuffer());
  },
});
