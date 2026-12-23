import type { Template, TemplateType } from "contract";
import { REGISTER_PATH } from "@/core/config/paths";

export const TEMPLATES_PATH = `${REGISTER_PATH}/plantillas`;
export const NEW_TEMPLATE_PATH = `${TEMPLATES_PATH}/nueva`;
export const TEMPLATE_ROUTE = `${TEMPLATES_PATH}/:id`;
export const templatePath = (id: string) => `${TEMPLATES_PATH}/${id}`;

export const CAPTURE_ROUTE = `${REGISTER_PATH}/capturar/:id`;
export const capturePath = (id: string) => `${REGISTER_PATH}/capturar/${id}`;
export const BLANK_CAPTURE_PATH = `${REGISTER_PATH}/otro`;

/** «Guardar como plantilla» lleva en el enlace con qué empezar la nueva. */
export type NewTemplateState = {
  draft?: Pick<
    Template,
    "type" | "name" | "cents" | "accountId" | "toAccountId" | "categoryId" | "note"
  >;
};

/** Con qué abre la captura sin plantilla: el tipo que se tocó y lo demás que ya sepa la pantalla de la que se viene. */
export type BlankCaptureState = {
  start?: {
    type: TemplateType;
    cents?: number;
    /** Vacía, la que se propone. */
    accountId?: string;
    /** En una transferencia, a dónde llega. */
    toAccountId?: string;
    /** Al guardar se regresa a esta pantalla, con su aviso. Sin ella se confirma ahí mismo. */
    returnTo?: string;
    /** `note` se ve mientras la fecha elegida sea posterior a `date`. */
    cutoff?: { date: string; note: string };
  };
  /** El `id` de uno que el servidor no aceptó: abre con lo suyo, para corregirlo. */
  correct?: string;
};
