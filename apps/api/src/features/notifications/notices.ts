import { monthLabel } from "contract";

/*
 * Los textos de los avisos. Se ven con el dispositivo bloqueado: nunca llevan montos ni notas (ADR 0013). Las rutas son
 * de `apps/web`.
 */

/** Lo que dice un aviso y a dónde lleva. */
export type NoticeContent = {
  title: string;
  body: string;
  /** La ruta de la app que se abre al tocarlo. La dirección completa se arma al enviar. */
  url: string;
  /** Uno nuevo con el mismo `tag` sustituye al que siga a la vista. */
  tag: string;
};

/** Un aviso y cuánto tiene sentido entregarlo tarde. */
export type Notice = {
  message: NoticeContent;
  ttlSeconds: number;
  urgency: "normal" | "high";
  /** El número para el ícono de la app; sin él, el ícono se queda como estaba. */
  bubble?: number | undefined;
};

export const testNotice = (): Notice => ({
  message: {
    title: "Avisos activados",
    body: "Así te van a llegar en este dispositivo.",
    url: "/cuentas/ajustes",
    tag: "test",
  },
  ttlSeconds: 60,
  urgency: "high",
});

/** Los tres del día. Sin `ttlSeconds`: lo pone la tarea, que sabe cuánto le queda al día. */
export const templatesNotice = (count: number): NoticeContent => ({
  title: "Plantillas por registrar",
  body:
    count === 1 ? "Tienes una plantilla que ya toca." : `Tienes ${count} plantillas que ya tocan.`,
  url: "/registrar",
  tag: "templates",
});

export const cardPaymentNotice = (
  { accountId, name }: { accountId: string; name: string },
  daysLeft: number,
): NoticeContent => ({
  title: `Pago de «${name}»`,
  body:
    daysLeft === 0
      ? "Hoy es la fecha límite para pagarla."
      : `La fecha límite para pagarla es en ${daysLeft} días.`,
  url: `/cuentas/tarjetas/${accountId}`,
  tag: `card-${accountId}`,
});

export const monthClosingNotice = (month: string, isReminder: boolean): NoticeContent => ({
  title: isReminder ? "Falta cerrar el mes" : "Toca cerrar el mes",
  body: isReminder
    ? `${monthLabel(month)} sigue sin cerrar.`
    : `${monthLabel(month)} ya terminó. Cuadra tus cuentas y ciérralo.`,
  url: `/cuentas/cierre/${month}`,
  tag: "closing",
});

export type AssistantNoticeAction = "create" | "edit" | "undo";

const DONE: Record<AssistantNoticeAction, string> = {
  create: "Registró",
  edit: "Corrigió",
  undo: "Deshizo",
};

/** No dice cuántos: varios seguidos comparten `tag`, y solo se ve el último. */
export const assistantNotice = (
  { id, name }: { id: string; name: string },
  action: AssistantNoticeAction,
): Notice => ({
  message: {
    title: name,
    body: `${DONE[action]} algo en tus movimientos.`,
    url: "/movimientos",
    tag: `assistant-${id}`,
  },
  ttlSeconds: 24 * 60 * 60,
  urgency: "normal",
});
