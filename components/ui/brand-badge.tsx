import Image from "next/image";
import { BRAND_LOGOS } from "@/lib/brand-logos";
import { inkFor, type Brand } from "@/lib/brands";

/** A rounded tile for a bank, wallet or shop. Uses the logo file when there is one, else the brand's letters on its usual colour. */
export function BrandBadge({ brand, size = 40 }: { brand: Brand; size?: number }) {
  const logo = BRAND_LOGOS[brand.id];
  if (logo) {
    return (
      <span role="img" aria-label={brand.name} title={brand.name} className="inline-flex shrink-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5" style={{ width: size, height: size }}>
        <Image src={`/brands/${logo}`} alt="" width={size * 2} height={size * 2} className="size-full object-contain" />
      </span>
    );
  }
  const letters = brand.short.length;
  const fontSize = Math.round(size * (letters >= 3 ? 0.3 : letters === 2 ? 0.36 : 0.45));
  return (
    <span
      role="img"
      aria-label={brand.name}
      title={brand.name}
      className="inline-flex shrink-0 select-none items-center justify-center rounded-xl font-bold tracking-tight shadow-sm ring-1 ring-black/5"
      style={{ width: size, height: size, background: brand.color, color: inkFor(brand.color), fontSize, lineHeight: 1 }}
    >
      {brand.short}
    </span>
  );
}
