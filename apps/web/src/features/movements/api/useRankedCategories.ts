import { useQuery } from "@tanstack/react-query";
import { addDays } from "contract";
import { useMemo } from "react";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { rankCategories } from "../utils/rank-categories.ts";
import { movementTotalsQuery } from "./movements.queries.ts";

/** Días que cuentan para saber cuáles se usan más, con hoy incluido. */
const RECENT_DAYS = 90;

/** Las categorías activas, de la más usada a la menos. Espera a las dos: si no, se reordenarían a la vista. */
export function useRankedCategories(today: string) {
  const categories = useQuery(categoriesQuery);
  const usage = useQuery(
    movementTotalsQuery({ from: addDays(today, 1 - RECENT_DAYS), to: today }, "category"),
  );
  const ranked = useMemo(
    () => categories.data && usage.data && rankCategories(categories.data, usage.data),
    [categories.data, usage.data],
  );
  return { ranked, queries: [categories, usage] };
}
