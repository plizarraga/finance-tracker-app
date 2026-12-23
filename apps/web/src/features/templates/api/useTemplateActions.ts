import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Template } from "contract";
import { useNavigate } from "react-router";
import { reserveId } from "@/core/http/create-once";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { createMovement, deleteMovement } from "@/features/movements/api/movement-writes";
import { shortMoney } from "@/shared/utils/money";
import { capturePath } from "../template-paths.ts";
import { hasArchived, movementFrom, templateInput } from "../utils/template-content.ts";
import {
  changeTemplate,
  createTemplate,
  deleteTemplate,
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
    use(template: Template) {
      const { name, cents } = template;
      if (cents === null || hasArchived(template, [...accounts, ...categories])) {
        return void navigate(capturePath(template.id));
      }
      // El contenido y el `id` se fijan aquí: reintentar manda exactamente lo mismo.
      const content = movementFrom(template, today);
      const id = reserveId(queryClient, content);
      notice.start({
        key: `use:${template.id}`,
        running: "Guardando…",
        done: `${name}, ${shortMoney(cents)} guardado`,
        failed: `No se guardó ${name}.`,
        run: () => createMovement(queryClient, id, content),
        undo: () => deleteMovement(queryClient, id),
      });
    },

    skip({ id, name }: Template, dueDate: string) {
      let skipped: Template | undefined;
      notice.start({
        key: `skip:${id}`,
        running: "Saltando…",
        done: `${name}: se saltó esta vez`,
        failed: `No se saltó ${name}.`,
        run: async () => {
          skipped = await skipTemplate(queryClient, id, dueDate);
        },
        undo: async () => skipped && undoSkip(queryClient, skipped, dueDate),
      });
    },

    pin({ id, name }: Template, pinned: boolean) {
      notice.start({
        key: `pin:${id}`,
        running: "Guardando…",
        done: pinned ? `${name} quedó arriba` : `${name} ya no está arriba`,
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
        done: `Se borró ${name}`,
        failed: `No se borró ${name}.`,
        run: () => deleteTemplate(queryClient, id),
        undo: () => createTemplate(queryClient, id, templateInput(template)),
        showOnNext: true,
      });
    },
  };
}
