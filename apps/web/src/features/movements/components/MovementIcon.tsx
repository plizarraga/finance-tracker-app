import type { MovementType } from "contract";
import {
  ArrowLeftRight,
  type LucideIcon,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";
import { IconCircle } from "@/shared/components/IconCircle";

const ICONS: Record<MovementType, LucideIcon> = {
  expense: ShoppingBag,
  income: Plus,
  transfer: ArrowLeftRight,
  adjustment: SlidersHorizontal,
};

/** El icono de una fila según su tipo: la forma los distingue, no solo el color. */
export function MovementIcon({ type }: { type: MovementType }) {
  return <IconCircle icon={ICONS[type]} tone={type === "income" ? "income" : "neutral"} />;
}
