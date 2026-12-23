import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ApiError } from "./client.ts";
import { createOnce, forgetUnsaved, reserveAttempt } from "./create-once.ts";

let queryClient: QueryClient;
const create = vi.fn<(content: object) => Promise<unknown>>();
const replace = vi.fn<(id: string, content: object) => Promise<unknown>>();
const save = (id: string, content: object) =>
  createOnce(queryClient, id, content, { create, replace });
const reserve = (content: object) => reserveAttempt(queryClient, content);
const offline = () => create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
/** Se cierra la app y se vuelve a abrir: solo queda lo guardado en el teléfono. */
const reopen = () => void (queryClient = new QueryClient());
const rejection = (status: number, code: string) =>
  new ApiError(status, { error: { code, message: "No" } });

beforeEach(() => {
  queryClient = new QueryClient();
  create.mockReset().mockResolvedValue(undefined);
  replace.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("lo que quedó sin respuesta conserva su id; al guardarse, uno igual ya es otro", async () => {
  const { id } = reserve({ name: "Café" });
  offline();
  await expect(save(id, { name: "Café" })).rejects.toThrow();
  expect(reserve({ name: "Café" }).id).toBe(id);
  expect(reserve({ name: "Tacos" }).id).not.toBe(id);

  await save(id, { name: "Café" });
  expect(reserve({ name: "Café" }).id).not.toBe(id);
});

test("lo que la API rechazó no reserva su id", async () => {
  create.mockRejectedValueOnce(rejection(422, "account_archived"));
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  expect(reserve({ name: "Café" }).id).not.toBe("uno");
});

test("si el intento sin respuesta sí había llegado, lo corrige en vez de duplicarlo", async () => {
  offline();
  await expect(save("uno", { cents: 100 })).rejects.toThrow();
  create.mockRejectedValueOnce(rejection(409, "id_already_used"));
  await save("uno", { cents: 200 });
  expect(replace).toHaveBeenCalledExactlyOnceWith("uno", { cents: 200 });
  expect(reserve({ cents: 100 }).id).not.toBe("uno");
});

test("cerrar la app no olvida lo que quedó sin respuesta", async () => {
  offline();
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  reopen();
  expect(reserve({ name: "Café" }).id).toBe("uno");
  await save("uno", { name: "Café" });
  reopen();
  expect(reserve({ name: "Café" }).id).not.toBe("uno");
});

test("si la fecha de la plantilla ya avanzó, repetirlo manda lo mismo que la primera vez", async () => {
  const first = { name: "Celular", templateId: "p", templateDueDate: "2026-12-23" };
  offline();
  await expect(save("uno", first)).rejects.toThrow();
  reopen();
  expect(reserve({ name: "Celular", templateId: "p" })).toEqual({ id: "uno", content: first });
});

test("al día siguiente uno igual ya es otro", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 23, 50) });
  offline();
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  vi.setSystemTime(new Date(2026, 11, 23, 0, 5));
  expect(reserve({ name: "Café" }).id).not.toBe("uno");
});

test("sin poder guardar en el teléfono lo recuerda mientras siga abierta", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Sin espacio", "QuotaExceededError");
  });
  offline();
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  expect(reserve({ name: "Café" }).id).toBe("uno");
});

test("al irse la sesión no queda nada, ni en el teléfono", async () => {
  offline();
  await expect(save("uno", { name: "Café" })).rejects.toThrow();
  forgetUnsaved(queryClient);
  expect(reserve({ name: "Café" }).id).not.toBe("uno");
  expect(JSON.stringify(localStorage)).not.toContain("Café");
});

test("algo dañado en el teléfono se ignora", () => {
  localStorage.setItem("unsaved", '[{"id":1}]');
  expect(reserve({ name: "Café" }).content).toEqual({ name: "Café" });
});
