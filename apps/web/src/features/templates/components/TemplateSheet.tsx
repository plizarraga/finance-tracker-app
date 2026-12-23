import type { Template } from "contract";
import { useNavigate } from "react-router";
import { Sheet } from "@/components/ui/sheet";
import { SheetOption } from "@/shared/components/SheetOption";
import type { useTemplateActions } from "../api/useTemplateActions.ts";
import { capturePath, templatePath } from "../template-paths.ts";

type Props = {
  template: Template;
  actions: ReturnType<typeof useTemplateActions>;
  onClose: () => void;
  /** En Plantillas también se fija arriba. */
  canPin?: boolean;
};

/** Lo que se puede hacer con una plantilla además de registrarla. */
export function TemplateSheet({ template, actions, onClose, canPin = false }: Props) {
  const navigate = useNavigate();
  const { id, name, nextDate, pinned } = template;
  const go = (path: string) => void navigate(path, { replace: true });
  return (
    <Sheet title={name} onClose={onClose}>
      <SheetOption onClick={() => go(capturePath(id))}>Cambiar monto o fecha</SheetOption>
      {nextDate && (
        <SheetOption
          onClick={() => {
            actions.skip(template, nextDate);
            onClose();
          }}
        >
          Saltar esta vez
        </SheetOption>
      )}
      {canPin && (
        <SheetOption
          onClick={() => {
            actions.pin(template, !pinned);
            onClose();
          }}
        >
          {pinned ? "Quitar de arriba" : "Fijar arriba"}
        </SheetOption>
      )}
      <SheetOption onClick={() => go(templatePath(id))}>Editar plantilla</SheetOption>
    </Sheet>
  );
}
