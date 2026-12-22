/**
 * Yearly road tax (cukai jalan) for a petrol or diesel saloon car owned by a person, in Peninsular Malaysia.
 *
 * Rates are JPJ's own "Garis Panduan Pengiraan LKM" schedule (Aturan research report, 2026-12-20). Cars that are not
 * saloons (SUV, MPV, 4x4), company cars, electric cars and Sabah, Sarawak, Labuan, Langkawi and Pangkor pay other
 * amounts, so they are not worked out here. The amount MyJPJ shows when you renew is always the final one.
 */

type Band = { upTo: number; baseSen: number; perCcSen: number; from: number };

// Up to 1,600cc each band is a flat amount (per-cc is 0). Above it: a base amount plus sen for every cc above `from`.
const BANDS: readonly Band[] = [
  { upTo: 1000, baseSen: 2000, perCcSen: 0, from: 0 },
  { upTo: 1200, baseSen: 5500, perCcSen: 0, from: 0 },
  { upTo: 1400, baseSen: 7000, perCcSen: 0, from: 0 },
  { upTo: 1600, baseSen: 9000, perCcSen: 0, from: 0 },
  { upTo: 1800, baseSen: 20000, perCcSen: 40, from: 1600 },
  { upTo: 2000, baseSen: 28000, perCcSen: 50, from: 1800 },
  { upTo: 2500, baseSen: 38000, perCcSen: 100, from: 2000 },
  { upTo: 3000, baseSen: 88000, perCcSen: 250, from: 2500 },
  { upTo: Infinity, baseSen: 213000, perCcSen: 450, from: 3000 },
];

export const MAX_ENGINE_CC = 10000;

/** Yearly road tax in sen, or null when the engine size is not a sensible whole number. */
export function roadTaxSaloonPeninsular(engineCc: number): number | null {
  if (!Number.isInteger(engineCc) || engineCc < 1 || engineCc > MAX_ENGINE_CC) return null;
  const band = BANDS.find((b) => engineCc <= b.upTo)!;
  return band.baseSen + band.perCcSen * Math.max(0, engineCc - band.from);
}
