import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SkippedTemplate, Template } from "contract";
import { useNavigate } from "react-router";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { savedText } from "@/features/movements/api/movement-writes";
import { shortMoney } from "@/shared/utils/money";
import { outboxWriter } from "../outbox/outbox.ts";
import { capturePath } from "../template-paths.ts";
import { hasArchived, movementFrom } from "../utils/template-content.ts";
import { earlyNote } from "../utils/template-phrases.ts";
import {
  changeTemplate,
  deleteTemplate,
  restoreTemplate,
  skipTemplate,
  undoSkip,
} from "./template-writes.ts";

/** Lo que se hace con una plantilla de un toque. Cada una se cuenta en el aviso y se puede deshacer. */
export function useTemplateActions(today: string) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  const navigate = useNavigate();
  const accounts = useAccountNames().data ?? [];
  const categories = useQuery(categoriesQuery).data ?? [];

  return {
    /** La registra con fecha de hoy. Si le falta el monto o usa algo archivado, abre el teclado. */
    register(template: Template) {
      const { name, cents } = template;
      if (cents === null || hasArchived(template, [...accounts, ...categories])) {
        return void navigate(capturePath(template.id));
      }
      // El contenido y el `id` se fijan aquí: reintentar manda exactamente lo mismo.
      const id = crypto.randomUUID();
      const content = movementFrom(template, today);
      const note = earlyNote(content, today);
      const writer = outboxWriter(queryClient);
      notice.start({
        key: `register:${template.id}`,
        running: "Guardando…",
        done: (result) => `${name}, ${shortMoney(cents)} ${savedText(result, note)}`,
        failed: `No se guardó ${name}.`,
        run: () => writer.create(id, content),
        undo: () => writer.remove(id),
      });
    },

    skip(template: Template, dueDate: string) {
      const { id, name } = template;
      let answer: SkippedTemplate | undefined;
      notice.start({
        key: `skip:${id}`,
        running: "Saltando…",
        done: `«${name}»: se saltó esta vez`,
        // La fecha ya había avanzado, por ejemplo en otro teléfono: deshacer regresaría una ya registrada.
        unchanged: () => (answer?.skipped === false ? `«${name}» ya estaba al día` : undefined),
        failed: `No se saltó «${name}».`,
        run: async () => {
          answer = await skipTemplate(queryClient, id, dueDate);
        },
        undo: async () => answer && undoSkip(queryClient, template, answer.template.nextDate),
      });
    },

    pin({ id, name }: Template, pinned: boolean) {
      notice.start({
        key: `pin:${id}`,
        running: "Guardando…",
        done: pinned ? `«${name}» quedó arriba` : `«${name}» ya no está arriba`,
        failed: `No se guardó ${name}.`,
        run: () => changeTemplate(queryClient, id, () => ({ pinned })),
        undo: () => changeTemplate(queryClient, id, () => ({ pinned: !pinned })),
      });
    },

    /** Se llama desde la plantilla, y el aviso se ve en la lista a la que se vuelve. Dice si empezó. */
    remove(template: Template) {
      const { id, name } = template;
      return notice.start({
        key: `remove:${id}`,
        running: "Borrando…",
        done: `Se borró «${name}»`,
        failed: `No se borró «${name}».`,
        run: () => deleteTemplate(queryClient, id),
        undo: () => restoreTemplate(queryClient, template),
        showOnNext: true,
      });
    },
  };
}
