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

  const radius = Math.max(8, Math.round(Math.min(width, height) / 40));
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
      const v = gray[y * width + x] < mean * bias ? 0 : 255;
      const o = (y * width + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Scale that brings the long side into [MIN_EDGE, MAX_EDGE]. */
export function scaleFor(width: number, height: number): number {
  const long = Math.max(width, height);
  if (long > MAX_EDGE) return MAX_EDGE / long;
  if (long < MIN_EDGE) return MIN_EDGE / long;
  return 1;
}

/** Reads the photo (honouring the phone's rotation), scales it, and returns a PNG ready for OCR. */
export async function preparePhoto(file: Blob, options: { enhance?: boolean } = {}): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = scaleFor(bitmap.width, bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser cannot read photos.");
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (options.enhance !== false) {
      const image = ctx.getImageData(0, 0, width, height);
      const clean = enhanceGray(image.data, width, height);
      ctx.putImageData(new ImageData(clean as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    canvas.width = canvas.height = 0; // release the pixels at once: phones have little memory
    if (!blob) throw new Error("Could not prepare the photo.");
    return blob;
  } finally {
    bitmap.close();
  }
}
