import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { ApiError } from "./client.ts";
import { createOnce, reserveId } from "./create-once.ts";

let queryClient: QueryClient;
const create = vi.fn<(content: object) => Promise<unknown>>();
const replace = vi.fn<(id: string, content: object) => Promise<unknown>>();
const save = (id: string, content: object) =>
  createOnce(queryClient, id, content, { create, replace });
const rejection = (status: number, code: string) =>
  new ApiError(status, { error: { code, message: "No" } });

beforeEach(() => {
  queryClient = new QueryClient();
  create.mockReset().mockResolvedValue(undefined);
  replace.mockReset().mockResolvedValue(undefined);
});

test("lo que quedó sin respuesta conserva su id; al guardarse, uno igual ya es otro", async () => {
  const id = reserveId(queryClient, { name: "Café" });
  create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(save(id, { name: "Café" })).rejects.toThrow();
  expect(reserveId(queryClient, { name: "Café" })).toBe(id);
  expect(reserveId(queryClient, { name: "Tacos" })).not.toBe(id);

  await save(id, { name: "Café" });
  expect(reserveId(queryClient, { name: "Café" })).not.toBe(id);
});

test("lo que la API rechazó no reserva su id", async () => {
  create.mockRejectedValueOnce(rejection(422, "account_archived"));
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  expect(reserveId(queryClient, { name: "Café" })).not.toBe("uno");
});

test("si el intento sin respuesta sí había llegado, lo corrige en vez de duplicarlo", async () => {
  create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(save("uno", { cents: 100 })).rejects.toThrow();
  create.mockRejectedValueOnce(rejection(409, "id_already_used"));
  await save("uno", { cents: 200 });
  expect(replace).toHaveBeenCalledExactlyOnceWith("uno", { cents: 200 });
  expect(reserveId(queryClient, { cents: 100 })).not.toBe("uno");
});
