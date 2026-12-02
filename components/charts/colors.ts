/** Category colours: distinct in both themes and never the only way to tell categories apart (labels are always shown). */
export const CATEGORY_COLORS: Record<string, string> = {
  "Food & Drink": "#f59e0b",
  Transport: "#38bdf8",
  Fuel: "#f97316",
  "Tolls & Parking": "#6366f1",
  Groceries: "#10b981",
  "Bills & Utilities": "#a78bfa",
  Shopping: "#fb7185",
  Entertainment: "#2dd4bf",
  Other: "#94a3b8",
};

export function colorFor(label: string, index = 0): string {
  const palette = Object.values(CATEGORY_COLORS);
  return CATEGORY_COLORS[label] ?? palette[index % palette.length];
}
