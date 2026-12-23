import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vite-plus/test";
import type { Env } from "../../../core/config/env.ts";
import worker from "../../../index.ts";

/**
 * Pone el reloj a esa hora y corre la tarea programada del Worker, como lo hace Cloudflare. `bindings` cambia lo que
 * recibe.
 */
export async function runDailyTask(at: string, { bindings }: { bindings?: Partial<Env> } = {}) {
  const now = new Date(at);
  vi.setSystemTime(now);
  const controller = createScheduledController({ scheduledTime: now, cron: "0 * * * *" });
  await worker.scheduled(controller, { ...env, ...bindings }, createExecutionContext());
}
