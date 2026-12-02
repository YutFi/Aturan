import { CircleDashed, CircleParking, Car, Clapperboard, Fuel, Receipt, ShoppingBag, ShoppingBasket, Utensils, type LucideIcon } from "lucide-react";
import { colorFor } from "@/components/charts/colors";

const ICONS: Record<string, LucideIcon> = {
  "Food & Drink": Utensils,
  Transport: Car,
  Fuel,
  "Tolls & Parking": CircleParking,
  Groceries: ShoppingBasket,
  "Bills & Utilities": Receipt,
  Shopping: ShoppingBag,
  Entertainment: Clapperboard,
  Other: CircleDashed,
};

/** A small rounded tile with the category's icon. The category name is always written next to it. */
export function CategoryIcon({ category, size = 40 }: { category: string; size?: number }) {
  const Icon = ICONS[category] ?? CircleDashed;
  const color = colorFor(category);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-xl"
      style={{ width: size, height: size, background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}
