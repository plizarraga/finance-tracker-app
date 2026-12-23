import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { useToday } from "@/shared/hooks/useToday";
import { readSearch, type Search, searchPath } from "../search-state.ts";

/** La búsqueda que dice la dirección, y cómo cambiarla sin salir de `path`. */
export function useSearch(path: string) {
  const today = useToday();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const search = useMemo(() => readSearch(params, today), [params, today]);
  const categories = useQuery(categoriesQuery);
  const accounts = useAccountNames();
  const pickedId = search.categoryId ?? search.accountId;
  /** El nombre de la categoría o la cuenta que se abrió. */
  const picked = [...(categories.data ?? []), ...(accounts.data ?? [])].find(
    ({ id }) => id === pickedId,
  )?.name;

  /** Ajustar la búsqueda reemplaza la entrada del historial; abrir una categoría o un mes la agrega. */
  const change = (next: Partial<Search>) =>
    void navigate(searchPath({ ...search, ...next }, path), { replace: true });

  return {
    today,
    search,
    change,
    /** Lo que va escrito en el campo. */
    text: pickedId ? (picked ?? "") : search.text,
    /** Lo buscado, como se lee: el texto o el nombre de la categoría o la cuenta. */
    label: pickedId ? picked : search.text.trim(),
    /** Escribir algo nuevo busca en todo: suelta la categoría o la cuenta que se había abierto. */
    onSearch: (text: string) => change({ text, categoryId: undefined, accountId: undefined }),
  };
}
