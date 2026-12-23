import type { UseFormRegisterReturn } from "react-hook-form";
import { SelectRow } from "@/shared/components/SelectRow";
import { TERM_OPTIONS } from "../utils/term.ts";

/** Cuánto dura el token. */
export const TermRow = ({ field }: { field: UseFormRegisterReturn }) => (
  <SelectRow
    label="Caducidad"
    options={TERM_OPTIONS}
    note="Al cumplirse deja de entrar, hasta que le cambies el token."
    field={field}
  />
);
