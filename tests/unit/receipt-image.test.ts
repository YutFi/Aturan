import { describe, expect, it } from "vitest";
import { enhanceGray, scaleFor, MAX_EDGE, MIN_EDGE } from "@/lib/receipt-image";

function rgba(w: number, h: number, pixel: (x: number, y: number) => number) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    a[o] = a[o + 1] = a[o + 2] = pixel(x, y);
    a[o + 3] = 255;
  }
  return a;
}

describe("enhanceGray", () => {
  it("turns dark text on a shadowed page into black on white", () => {
    // A page that fades from bright to dim, with a dark stroke across it.
    const w = 200, h = 100;
    const img = rgba(w, h, (x, y) => (y >= 48 && y <= 52 && x > 20 && x < 180 ? 40 + x * 0.2 : 230 - x * 0.5));
    const out = enhanceGray(img, w, h);
    expect(out[(50 * w + 100) * 4]).toBe(0); // ink
    expect(out[(10 * w + 10) * 4]).toBe(255); // bright paper
    expect(out[(10 * w + 190) * 4]).toBe(255); // shadowed paper is still paper
  });

  it("keeps the size and is opaque", () => {
    const out = enhanceGray(rgba(5, 4, () => 128), 5, 4);
    expect(out.length).toBe(5 * 4 * 4);
    expect(out[3]).toBe(255);
  });
});

describe("scaleFor", () => {
  it("shrinks big photos, enlarges tiny ones, leaves the rest", () => {
    expect(scaleFor(3024, 4032) * 4032).toBeCloseTo(MAX_EDGE);
    expect(scaleFor(500, 700) * 700).toBeCloseTo(MIN_EDGE);
    expect(scaleFor(1500, 2000)).toBe(1);
  });
});
