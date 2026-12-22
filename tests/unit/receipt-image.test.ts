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
    const img = rgba(w, h, (x, y) => (y >= 49 && y <= 51 && x > 20 && x < 180 ? 40 + x * 0.2 : 230 - x * 0.5));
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

import { detectReceiptBox } from "@/lib/receipt-image";

describe("detectReceiptBox", () => {
  // A dark desk with a bright sheet of paper (with dark text lines) on it.
  const w = 120, h = 160;
  const desk = (x: number, y: number) => {
    const paper = x >= 30 && x < 90 && y >= 20 && y < 140;
    if (!paper) return 40;
    return y % 8 < 2 && x > 40 && x < 80 ? 30 : 220;
  };

  it("finds the paper against a dark desk", () => {
    const box = detectReceiptBox(rgba(w, h, desk), w, h)!;
    expect(box).not.toBeNull();
    // The paper is x 30..90, y 20..140; the box hugs it, trimmed slightly inside.
    expect(Math.abs(box.x - 30 / w)).toBeLessThan(0.03);
    expect(Math.abs(box.x + box.width - 90 / w)).toBeLessThan(0.03);
    expect(Math.abs(box.y - 20 / h)).toBeLessThan(0.03);
    expect(Math.abs(box.y + box.height - 140 / h)).toBeLessThan(0.03);
    expect(box.width).toBeLessThan(0.7);
  });

  it("returns null when the paper already fills the frame or there is no paper", () => {
    expect(detectReceiptBox(rgba(w, h, () => 230), w, h)).toBeNull();
    expect(detectReceiptBox(rgba(w, h, (x, y) => (x > 2 && x < 118 && y > 2 && y < 158 ? 220 : 40)), w, h)).toBeNull();
    expect(detectReceiptBox(rgba(w, h, () => 30), w, h)).toBeNull();
  });
});

import { estimateSkew } from "@/lib/receipt-image";

describe("estimateSkew", () => {
  // Rows of "text" (short dark dashes) laid along a line tilted by `deg`.
  function tilted(deg: number) {
    const w = 400, h = 400, t = Math.tan((deg * Math.PI) / 180);
    return rgba(w, h, (x, y) => {
      const row = y - (x - 200) * t; // undo the tilt, then lay rows 16 px apart
      const inRow = ((row % 16) + 16) % 16 < 5;
      return inRow && x % 7 < 5 ? 0 : 255;
    });
  }
  it("measures the tilt of text rows", () => {
    for (const deg of [-5, -2, 3.5, 6]) {
      expect(Math.abs(estimateSkew(tilted(deg), 400, 400) - deg)).toBeLessThan(0.6);
    }
  });
  it("leaves straight text and blank pages alone", () => {
    expect(estimateSkew(tilted(0), 400, 400)).toBe(0);
    expect(estimateSkew(rgba(100, 100, () => 255), 100, 100)).toBe(0);
  });
});
