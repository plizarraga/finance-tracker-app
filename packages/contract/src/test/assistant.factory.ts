import type { z } from "zod";
import type { createAssistantSchema } from "../assistants.schema.ts";
import { uniqueName } from "./unique-name.ts";

/** Lo que se manda al crear un asistente. */
export type AssistantBody = z.input<typeof createAssistantSchema>;

export const buildNewAssistant = (change: Partial<AssistantBody> = {}): AssistantBody => ({
  name: uniqueName(),
  timeZone: "America/Hermosillo",
  expiresInDays: null,
  ...change,
});
