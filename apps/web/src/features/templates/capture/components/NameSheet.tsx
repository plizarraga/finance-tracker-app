import { MAX_NAME_LENGTH } from "contract";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

type Props = { value: string; onSelect: (name: string) => void; onClose: () => void };

/** El campo es lo primero de la hoja: `<dialog>` le da el foco al abrir. */
export function NameSheet({ value, onSelect, onClose }: Props) {
  const { register, handleSubmit } = useForm({ defaultValues: { name: value } });
  return (
    <Sheet title="¿Cómo se llama?" onClose={onClose}>
      <form
        noValidate
        onSubmit={handleSubmit(({ name }) => {
          onSelect(name.trim());
          onClose();
        })}
      >
        <input
          aria-label="Nombre"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={MAX_NAME_LENGTH}
          {...register("name")}
          className="mt-2 h-14 w-full rounded-2xl border bg-background px-4 font-medium"
        />
        <Button type="submit" variant="primary" className="mt-6">
          Listo
        </Button>
      </form>
    </Sheet>
  );
}
