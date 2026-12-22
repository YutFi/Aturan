/**
 * Gets a receipt photo ready for OCR, entirely on the phone.
 *
 * `enhanceGray` is pure (a plain array in, a plain array out) so it can be unit tested without a browser.
 * `preparePhoto` needs the browser's canvas.
 */

/** Longest side, in pixels, that the photo is scaled to before reading. A 12-megapixel photo is far more than OCR needs. */
export const MAX_EDGE = 2400;
/** Photos smaller than this on their long side are scaled up: tiny text reads badly. */
export const MIN_EDGE = 1400;
/** Size of the small copy used to find the receipt in the photo. */
const DETECT_EDGE = 360;
/** When the receipt was found in the photo, its width is scaled to this: about 25 pixels per printed character. */
export const RECEIPT_WIDTH = 1300;

/**
 * Turns an RGBA image into clean black text on white: grey, then a local threshold (each pixel is compared with the
 * average of its neighbourhood), which copes with shadows and uneven light that a single global threshold cannot.
 * Returns an RGBA array of the same size.
 */
export function enhanceGray(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const n = width * height;
  const gray = new Uint8ClampedArray(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    gray[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
  }

  // Integral image: the sum of any rectangle in four reads.
  const w1 = width + 1;
  const integral = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * w1 + x + 1] = integral[y * w1 + x + 1] + row;
    }
  }

  // Paper brightness: the 90th percentile, so a dark desk or a thick edge of the photo is never mistaken for ink.
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) hist[gray[i]]++;
  let acc = 0, paper = 255;
  for (let t = 0; t < 256; t++) { acc += hist[t]; if (acc >= n * 0.9) { paper = t; break; } }

  const long = Math.max(width, height);
  const radius = Math.max(8, Math.round(long / 50));
  const near = Math.max(3, Math.round(long / 100));
  const bias = 0.93; // a pixel must be clearly darker than its surroundings to count as ink
  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const sum = integral[y1 * w1 + x1] - integral[y0 * w1 + x1] - integral[y1 * w1 + x0] + integral[y0 * w1 + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      // Ink is a thin stroke on paper: just around it, the page is mostly bright. A big dark patch (the desk) is not ink.
      const nx0 = Math.max(0, x - near), nx1 = Math.min(width, x + near + 1), ny0 = Math.max(0, y - near), ny1 = Math.min(height, y + near + 1);
      const nearSum = integral[ny1 * w1 + nx1] - integral[ny0 * w1 + nx1] - integral[ny1 * w1 + nx0] + integral[ny0 * w1 + nx0];
      const nearMean = nearSum / ((nx1 - nx0) * (ny1 - ny0));
      const v = gray[y * width + x] < mean * bias && nearMean > paper * 0.55 ? 0 : 255;
      const o = (y * width + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * How much the text lines tilt, in degrees (positive = the right end is lower), from a cleaned black-on-white RGBA image.
 * Tries small angles and keeps the one where the ink piles up into the sharpest rows: straight text gives dense rows with
 * clean gaps between them. Returns 0 when there is too little ink to tell.
 */
export function estimateSkew(rgba: Uint8ClampedArray, width: number, height: number, maxDegrees = 8): number {
  const xs: number[] = [], ys: number[] = [];
  // Skip the outer 4%: edges of the photo and the desk are not text.
  const mx = Math.round(width * 0.04), my = Math.round(height * 0.04);
  for (let y = my; y < height - my; y += 2) {
    for (let x = mx; x < width - mx; x += 2) {
      if (rgba[(y * width + x) * 4] === 0) { xs.push(x); ys.push(y); }
    }
  }
  if (xs.length < 300) return 0;
  const bin = Math.max(2, Math.round(Math.min(width, height) / 200));
  const offset = width * Math.sin((maxDegrees * Math.PI) / 180) + 2;
  const size = Math.ceil((height + 2 * offset) / bin) + 2;
  const score = (deg: number) => {
    const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    const counts = new Float64Array(size);
    for (let i = 0; i < xs.length; i++) counts[Math.floor((ys[i] * c - xs[i] * s + offset) / bin)]++;
    let sum = 0;
    for (let i = 0; i < size; i++) sum += counts[i] * counts[i];
    return sum;
  };
  let best = 0, bestScore = score(0);
  for (let d = -maxDegrees; d <= maxDegrees; d += 0.5) {
    const sc = score(d);
    if (sc > bestScore) { bestScore = sc; best = d; }
  }
  // Refine around the winner.
  const centre = best;
  for (let d = centre - 0.4; d <= centre + 0.4; d += 0.1) {
    const sc = score(d);
    if (sc > bestScore) { bestScore = sc; best = d; }
  }
  // Only straighten when the gain is clear: a tiny gain is noise.
  return Math.abs(best) < 0.4 ? 0 : best;
}

export type Box = { x: number; y: number; width: number; height: number };

/**
 * Finds the receipt (a big, bright piece of paper) in a small RGBA copy of the photo and returns its box, as a fraction
 * of the image (0 to 1), with a little room around it. Returns null when there is no clear paper against a darker
 * background (a white table, say), and then the whole photo is read as before.
 */
export function detectReceiptBox(rgba: Uint8ClampedArray, width: number, height: number): Box | null {
  const n = width * height;
  const gray = new Uint8Array(n);
  const hist = new Array<number>(256).fill(0);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const g = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
    gray[i] = g;
    hist[gray[i]]++;
  }
  // Otsu: the brightness that best splits "paper" from "everything else".
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let wB = 0, sumB = 0, best = -1, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; threshold = t; }
  }

  // Biggest connected patch of bright pixels.
  const seen = new Uint8Array(n);
  let bestArea = 0, box: [number, number, number, number] | null = null;
  const stack: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || gray[start] <= threshold) continue;
    let area = 0, x0 = width, y0 = height, x1 = 0, y1 = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width, y = (i - x) / width;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !seen[i - 1] && gray[i - 1] > threshold) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < width - 1 && !seen[i + 1] && gray[i + 1] > threshold) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - width] && gray[i - width] > threshold) { seen[i - width] = 1; stack.push(i - width); }
      if (y < height - 1 && !seen[i + width] && gray[i + width] > threshold) { seen[i + width] = 1; stack.push(i + width); }
    }
    if (area > bestArea) { bestArea = area; box = [x0, y0, x1 + 1, y1 + 1]; }
  }
  if (!box) return null;
  const [x0, y0, x1, y1] = box;
  const boxArea = (x1 - x0) * (y1 - y0);
  // Too small to be the receipt, or it fills the frame already: nothing to crop.
  if (bestArea < n * 0.04 || boxArea > n * 0.85) return null;
  // The patch must be mostly paper, not a thin ring of reflections.
  if (bestArea < boxArea * 0.5) return null;
  // Trim a little: a tilted sheet's box always holds some desk at its corners, and printed text never touches the edge.
  const padX = -(x1 - x0) * 0.015, padY = -(y1 - y0) * 0.01;
  const left = Math.max(0, x0 - padX), top = Math.max(0, y0 - padY);
  const right = Math.min(width, x1 + padX), bottom = Math.min(height, y1 + padY);
  return { x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height };
}

/** Scale that brings the long side into [MIN_EDGE, MAX_EDGE]. */
export function scaleFor(width: number, height: number): number {
  const long = Math.max(width, height);
  if (long > MAX_EDGE) return MAX_EDGE / long;
  if (long < MIN_EDGE) return MIN_EDGE / long;
  return 1;
}

/** Reads the photo (honouring the phone's rotation), scales it, and returns a PNG ready for OCR. */
export async function preparePhoto(file: Blob, options: { enhance?: boolean; crop?: boolean; straighten?: boolean } = {}): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    // Find the receipt in a small copy, then read only that part of the full-size photo.
    let crop = { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height };
    let found = false;
    if (options.crop !== false) {
      const k = DETECT_EDGE / Math.max(bitmap.width, bitmap.height);
      const dw = Math.max(1, Math.round(bitmap.width * k)), dh = Math.max(1, Math.round(bitmap.height * k));
      const small = document.createElement("canvas");
      small.width = dw;
      small.height = dh;
      const sctx = small.getContext("2d", { willReadFrequently: true });
      if (sctx) {
        sctx.drawImage(bitmap, 0, 0, dw, dh);
        const box = detectReceiptBox(sctx.getImageData(0, 0, dw, dh).data, dw, dh);
        if (box) found = true;
        if (box) crop = { sx: box.x * bitmap.width, sy: box.y * bitmap.height, sw: box.width * bitmap.width, sh: box.height * bitmap.height };
      }
      small.width = small.height = 0;
    }
    const scale = found ? Math.min(RECEIPT_WIDTH / crop.sw, MAX_EDGE / Math.max(crop.sw, crop.sh) * (crop.sw / Math.min(crop.sw, crop.sh) > 1 ? 1 : 1)) : scaleFor(crop.sw, crop.sh);
    const width = Math.max(1, Math.round(crop.sw * scale));
    const height = Math.max(1, Math.round(crop.sh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser cannot read photos.");
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    let output = canvas;
    if (options.enhance !== false) {
      const image = ctx.getImageData(0, 0, width, height);
      const clean = enhanceGray(image.data, width, height);
      ctx.putImageData(new ImageData(clean as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
      // A hand-held photo is rarely level. Straighten the text lines so labels and their amounts stay on one row.
      const skew = options.straighten === false ? 0 : estimateSkew(clean, width, height);
      if (skew !== 0) {
        const rad = (-skew * Math.PI) / 180;
        const w2 = Math.ceil(width * Math.abs(Math.cos(rad)) + height * Math.abs(Math.sin(rad)));
        const h2 = Math.ceil(width * Math.abs(Math.sin(rad)) + height * Math.abs(Math.cos(rad)));
        const rotated = document.createElement("canvas");
        rotated.width = w2;
        rotated.height = h2;
        const rctx = rotated.getContext("2d");
        if (rctx) {
          rctx.fillStyle = "#fff";
          rctx.fillRect(0, 0, w2, h2);
          rctx.translate(w2 / 2, h2 / 2);
          rctx.rotate(rad);
          rctx.drawImage(canvas, -width / 2, -height / 2);
          output = rotated;
        }
      }
    }
    const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, "image/png"));
    if (output !== canvas) output.width = output.height = 0;
    canvas.width = canvas.height = 0; // release the pixels at once: phones have little memory
    if (!blob) throw new Error("Could not prepare the photo.");
    return blob;
  } finally {
    bitmap.close();
  }
}
