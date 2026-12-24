import type { Template } from "contract";
import { useNavigate } from "react-router";
import { Sheet } from "@/components/ui/sheet";
import { SheetAction } from "@/shared/components/SheetAction";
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
      <SheetAction label="Registrar con otro monto o fecha" onClick={() => go(capturePath(id))} />
      {nextDate && (
        <SheetAction
          label="Saltar esta vez"
          onClick={() => {
            actions.skip(template, nextDate);
            onClose();
          }}
        />
      )}
      {canPin && (
        <SheetAction
          label={pinned ? "Quitar de arriba" : "Fijar arriba"}
          onClick={() => {
            actions.pin(template, !pinned);
            onClose();
          }}
        />
      )}
      <SheetAction label="Editar plantilla" onClick={() => go(templatePath(id))} />
    </Sheet>
  );
}
