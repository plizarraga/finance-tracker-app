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
/** Intenta guardarlo y la petición falla con ese error, que también le llega a quien la pidió. */
async function failToSave(id: string, content: object, error: Error) {
  create.mockRejectedValueOnce(error);
  const received = await save(id, content).catch((reason: unknown) => reason);
  if (received !== error) throw new Error("El fallo no le llegó a quien guardaba");
}
const loseAnswer = (id: string, content: object) =>
  failToSave(id, content, new TypeError("Failed to fetch"));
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

test("lo que quedó sin respuesta conserva su id, y uno distinto tiene otro", async () => {
  const { id } = reserve({ name: "Café" });
  await loseAnswer(id, { name: "Café" });

  const same = reserve({ name: "Café" });
  const other = reserve({ name: "Tacos" });

  expect(same.id).toBe(id);
  expect(other.id).not.toBe(id);
});

test("cuando por fin se guarda, uno igual ya es otro", async () => {
  await loseAnswer("uno", { name: "Café" });
  await save("uno", { name: "Café" });

  const next = reserve({ name: "Café" });

  expect(next.id).not.toBe("uno");
});

test("lo que la API rechazó no reserva su id", async () => {
  await failToSave("uno", { name: "Café" }, rejection(422, "account_archived"));

  const next = reserve({ name: "Café" });

  expect(next.id).not.toBe("uno");
});

test("si el intento sin respuesta sí había llegado, lo corrige en vez de duplicarlo", async () => {
  await loseAnswer("uno", { cents: 100 });
  create.mockRejectedValueOnce(rejection(409, "id_already_used"));

  await save("uno", { cents: 200 });

  expect(replace).toHaveBeenCalledExactlyOnceWith("uno", { cents: 200 });
  expect(reserve({ cents: 100 }).id).not.toBe("uno");
});

test("cerrar la app no olvida lo que quedó sin respuesta", async () => {
  await loseAnswer("uno", { name: "Café" });

  reopen();

  expect(reserve({ name: "Café" }).id).toBe("uno");
});

test("cerrar la app no revive lo que sí se guardó", async () => {
  await loseAnswer("uno", { name: "Café" });
  await save("uno", { name: "Café" });

  reopen();

  expect(reserve({ name: "Café" }).id).not.toBe("uno");
});

test("si la fecha de la plantilla ya avanzó, repetirlo manda lo mismo que la primera vez", async () => {
  const first = { name: "Celular", templateId: "p", templateDueDate: "2026-12-23" };
  await loseAnswer("uno", first);
  reopen();

  const again = reserve({ name: "Celular", templateId: "p" });

  expect(again).toEqual({ id: "uno", content: first });
});

test("al día siguiente uno igual ya es otro", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 23, 50) });
  await loseAnswer("uno", { name: "Café" });

  vi.setSystemTime(new Date(2026, 11, 23, 0, 5));

  expect(reserve({ name: "Café" }).id).not.toBe("uno");
});

test("sin poder guardar en el teléfono lo recuerda mientras siga abierta", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Sin espacio", "QuotaExceededError");
  });
  await loseAnswer("uno", { name: "Café" });

  const again = reserve({ name: "Café" });

  expect(again.id).toBe("uno");
});

test("al irse la sesión no queda nada, ni en el teléfono", async () => {
  await loseAnswer("uno", { name: "Café" });

  forgetUnsaved(queryClient);

  expect(reserve({ name: "Café" }).id).not.toBe("uno");
  expect(JSON.stringify(localStorage)).not.toContain("Café");
});

test("algo dañado en el teléfono se ignora", () => {
  localStorage.setItem("unsaved", '[{"id":1}]');

  const { content } = reserve({ name: "Café" });

  expect(content).toEqual({ name: "Café" });
});
