import { SETTINGS_PATH } from "@/features/settings/settings-path";

export const ASSISTANTS_PATH = `${SETTINGS_PATH}/asistentes`;
export const CONNECT_PATH = `${ASSISTANTS_PATH}/conectar`;
/** Lo que han hecho todos, también los desconectados. */
export const CHANGES_PATH = `${ASSISTANTS_PATH}/historial`;
export const assistantPath = (id: string) => `${ASSISTANTS_PATH}/${id}`;
export const assistantChangesPath = (id: string) => `${assistantPath(id)}/historial`;
export const assistantTokenPath = (id: string) => `${assistantPath(id)}/token`;
