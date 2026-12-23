import type { Template, TemplateType } from "contract";
import { REGISTER_PATH } from "@/core/config/paths";

export const TEMPLATES_PATH = `${REGISTER_PATH}/plantillas`;
export const NEW_TEMPLATE_PATH = `${TEMPLATES_PATH}/nueva`;
export const TEMPLATE_ROUTE = `${TEMPLATES_PATH}/:id`;
export const templatePath = (id: string) => `${TEMPLATES_PATH}/${id}`;

export const CAPTURE_ROUTE = `${REGISTER_PATH}/capturar/:id`;
export const capturePath = (id: string) => `${REGISTER_PATH}/capturar/${id}`;
export const OTHER_PATH = `${REGISTER_PATH}/otro`;

/** «Guardar como plantilla» lleva en el enlace con qué empezar la nueva. */
export type NewTemplateState = {
  draft?: Pick<
    Template,
    "type" | "name" | "cents" | "accountId" | "toAccountId" | "categoryId" | "note"
  >;
};

/** Una pantalla que ya sabe qué falta registrar abre Otro con esto puesto, y al guardar se regresa a ella. */
export type OtherState = {
  start?: {
    type: TemplateType;
    cents: number;
    /** Vacía, la que se propone. */
    accountId: string;
    /** En una transferencia, a dónde llega. */
    toAccountId?: string;
    returnTo: string;
    /** `note` se ve mientras la fecha elegida sea posterior a `date`. */
    cutoff?: { date: string; note: string };
  };
};
